"""Filesystem helpers for project creation, status, dialogs, and plan persistence."""

import os
import sys
import subprocess
import json
import uuid

from modules import project_store
import shutil
from datetime import datetime, timezone

STATUS_FILENAME = "project_status.json"

def resolve_project_path(project_path, require_project_folder=False):
    """Validate and resolve a project path on disk."""
    if not project_path:
        return None, "Project path is required"
    resolved = os.path.realpath(project_path)
    if not os.path.exists(resolved):
        return None, "Project path not found"
    if not os.path.isdir(resolved):
        return None, "Project path is not a directory"
    if require_project_folder and not is_project_folder(resolved):
        return None, "Not a project folder"
    return resolved, None

def is_path_within(base_path, target_path):
    """Check whether target_path is inside base_path."""
    if not base_path or not target_path:
        return False
    base = os.path.realpath(base_path)
    target = os.path.realpath(target_path)
    try:
        return os.path.commonpath([base, target]) == base
    except ValueError:
        return False

def sanitize_filename(filename):
    """Return a safe basename suitable for writing into project folders."""
    if not filename:
        return None
    safe_name = os.path.basename(filename.strip())
    if not safe_name or safe_name in [".", ".."]:
        return None
    return safe_name

def _now_iso():
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()

def _status_path(base_path):
    """Return canonical path to the status file in Plan/."""
    return os.path.join(base_path, "Plan", STATUS_FILENAME)

def _legacy_status_path(base_path):
    """Return legacy path to status file at project root."""
    return os.path.join(base_path, STATUS_FILENAME)

def _safe_mtime_iso(path):
    """Return file modification date as ISO date or None."""
    try:
        return datetime.fromtimestamp(os.path.getmtime(path), tz=timezone.utc).date().isoformat()
    except Exception:
        return None

# Every EXDA project folder holds this file. It marks the folder as a project,
# so EXDA never treats an ordinary folder (for example a folder that only groups
# several projects) as a project. A file only counts when its contents match
# (JSON with this exact schema and a project id), not just its name.
PROJECT_MARKER = "exda-project.json"
PROJECT_MARKER_SCHEMA = "exda-project/1"


def project_marker_path(base_path):
    return os.path.join(base_path, PROJECT_MARKER)


def _is_legacy_project(base_path):
    """Projects made before the marker file existed.

    Recognised only by strong evidence: a Plan folder holding an EXDA status
    file or experiment plan. Folder names alone (Reports, Literature, ...) are
    not enough, because ordinary folders use them too.
    """
    plan_dir = os.path.join(base_path, "Plan")
    if not os.path.isdir(plan_dir):
        return False
    if os.path.isfile(os.path.join(plan_dir, STATUS_FILENAME)) or os.path.isfile(os.path.join(base_path, STATUS_FILENAME)):
        return True
    try:
        return any(name.startswith("Experiment_Plan") and name.endswith(".json") for name in os.listdir(plan_dir))
    except OSError:
        return False


def read_project_marker(base_path):
    """The project marker's contents, or None when missing or not a genuine EXDA marker."""
    path = project_marker_path(base_path)
    if not os.path.isfile(path):
        return None
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("schema") != PROJECT_MARKER_SCHEMA or not data.get("projectId"):
        return None
    return data


def is_project_folder(base_path):
    """True for an EXDA project folder: a genuine marker file, or an older project."""
    if not base_path or not os.path.isdir(base_path):
        return False
    return read_project_marker(base_path) is not None or _is_legacy_project(base_path)


def write_project_marker(base_path):
    """Write the project marker file if it is missing. Returns True when written.

    An existing file with this name is never overwritten, even if it is not a
    genuine marker; such a folder is then simply not treated as a project.
    """
    path = project_marker_path(base_path)
    if os.path.exists(path):
        return False
    project_store.write_json_atomic(path, {
        "schema": PROJECT_MARKER_SCHEMA,
        "projectId": uuid.uuid4().hex,
        "name": os.path.basename(os.path.normpath(base_path)),
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "note": "This file marks this folder as an EXDA project. Keep it; EXDA uses it to find projects.",
    })
    return True

def read_project_status(base_path):
    """Read project status JSON from canonical or legacy location."""
    if not base_path or not os.path.exists(base_path):
        return None
    status_file = _status_path(base_path)
    legacy_file = _legacy_status_path(base_path)
    if os.path.exists(status_file):
        try:
            with open(status_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return None
    if os.path.exists(legacy_file):
        try:
            with open(legacy_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return None
    return None

PROJECT_PATH_NOTE = (
    "Informational: folder where the project was last opened. "
    "Not used to locate files."
)


def ensure_project_status(base_path):
    """Create/update project status file with default metadata."""
    if not base_path or not os.path.exists(base_path):
        return None

    plan_dir = os.path.join(base_path, "Plan")
    if not os.path.exists(plan_dir):
        try:
            os.makedirs(plan_dir)
        except Exception:
            return None

    status_file = _status_path(base_path)
    now = _now_iso()
    existing = read_project_status(base_path) or {}
    if str(existing.get("status") or "").lower() == "archived":
        return existing  # archived = read-only: opening it changes nothing

    status = {
        "project_name": existing.get("project_name") or os.path.basename(base_path),
        # EXDA-Check C6: informational only. Updated to where the project was
        # opened this time; never used to resolve files (the path the app was
        # given is always used), so a copy on another PC still works.
        "project_path": base_path,
        "project_path_note": PROJECT_PATH_NOTE,
        "created_at": existing.get("created_at") or now,
        "updated_at": now,
        "last_opened_at": now,
        "status": existing.get("status") or "active",
        "tags": existing.get("tags") or [],
        "notes": existing.get("notes") or "",
    }

    try:
        project_store.save_json_tracked(base_path, status_file, status, action="ensure_project_status")
        return status
    except project_store.ProjectLockedError:
        return status  # read-only: another app has the project open for editing
    except Exception:
        return None

# JSON files EXDA keeps in Plan/ that are not experiment plans.
NON_PLAN_FILENAMES = frozenset({STATUS_FILENAME, "project_description.json"})


def is_plan_json_name(name):
    """True for a JSON file name in Plan/ that may hold an experiment plan."""
    return (
        bool(name)
        and name.lower().endswith(".json")
        and not name.startswith(".")
        and name not in NON_PLAN_FILENAMES
    )


def _latest_plan_file(plan_dir):
    """Return newest plan JSON file in a Plan directory."""
    if not plan_dir or not os.path.exists(plan_dir):
        return None
    plan_files = [
        os.path.join(plan_dir, f)
        for f in os.listdir(plan_dir)
        if is_plan_json_name(f)
    ]
    if not plan_files:
        return None
    return max(plan_files, key=os.path.getmtime)

def get_project_plan_summary(base_path):
    """Build a compact plan summary used by project list views."""
    if not base_path or not os.path.exists(base_path):
        return None

    plan_dir = os.path.join(base_path, "Plan")
    latest_plan = _latest_plan_file(plan_dir)
    if not latest_plan:
        return None

    try:
        with open(latest_plan, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception:
        return None

    experiments = data.get("experiments") or []
    total = len(experiments)
    done_count = len([e for e in experiments if e.get("done")])
    progress = int(round((done_count / total) * 100)) if total else 0

    def pick_first_string(*values):
        for value in values:
            if isinstance(value, str) and value.strip():
                return value.strip()
        return ""

    meta = data.get("meta") or {}
    if not isinstance(meta, dict):
        meta = {}

    objective = pick_first_string(
        meta.get("objective"),
        meta.get("objectives"),
        data.get("objective"),
        data.get("objectives"),
    )
    description = pick_first_string(
        meta.get("description"),
        data.get("description"),
    )
    if objective.lower() in ["objective", "n/a", "na", "none", "tbd", "todo"]:
        objective = ""
    if not description and objective:
        description = objective
    start_date = pick_first_string(meta.get("startDate"), data.get("startDate"))
    deadline = pick_first_string(meta.get("deadline"), data.get("deadline"))

    if total == 0:
        status = "planning"
    elif done_count >= total:
        status = "archived"
    else:
        status = "active"

    status_file = read_project_status(base_path) or {}
    override_status = status_file.get("status") if isinstance(status_file, dict) else None
    if override_status in ["planning", "active", "archived"]:
        status = override_status

    created_date = start_date or _safe_mtime_iso(latest_plan)

    return {
        "plan_name": data.get("planName") or os.path.splitext(os.path.basename(latest_plan))[0],
        "objective": objective,
        "description": description,
        "start_date": start_date,
        "deadline": deadline,
        "created_date": created_date,
        "experiments_total": total,
        "experiments_done": done_count,
        "progress": progress,
        "status": status,
    }

def archive_project(project_path):
    """Move a project into a local .trash archive directory.

    Only an EXDA project folder is moved (never a group folder or any other
    folder), and not while another window or computer has it open for
    editing (raises project_store.ProjectLockedError).
    """
    project_path, err = resolve_project_path(project_path, require_project_folder=True)
    if err:
        return False, "Only an EXDA project folder can be deleted" if err == "Not a project folder" else err
    # An archived project can still be moved to .trash (after a confirmation).
    project_store.assert_can_write(project_path, allow_archived=True)

    parent_dir = os.path.dirname(project_path)
    trash_dir = os.path.join(parent_dir, ".trash")
    try:
        os.makedirs(trash_dir, exist_ok=True)
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        base_name = os.path.basename(project_path.rstrip(os.sep))
        target_path = os.path.join(trash_dir, f"{base_name}__archived_{timestamp}")
        shutil.move(project_path, target_path)
        return True, target_path
    except Exception as e:
        return False, str(e)

MAX_UNARCHIVE_TEXT = 500


def update_project_status(project_path, status_value, context=None, unarchive_by=None, unarchive_reason=None):
    """Persist status in status file and mirror it into latest plan meta.

    Archiving records the date (archivedAt, local time with offset) and makes
    the project read-only (project_store.archived_status); unarchiving removes
    archivedAt and records unarchivedAt. Unarchiving needs the name of the
    person (unarchive_by) and a reason. Every archive and unarchive is kept in
    archiveHistory in the status file and in the change log, with `context`
    (e.g. the archive check summary). The status change itself is always
    allowed, also on an archived project.
    """
    if not project_path or not os.path.exists(project_path):
        return False, "Project path not found"
    if status_value not in ["planning", "active", "archived"]:
        return False, "Invalid status value"

    status = read_project_status(project_path) or ensure_project_status(project_path) or {}
    if not status:
        return False, "Could not load status file"

    was_archived = str(status.get("status") or "").lower() == "archived"
    unarchiving = was_archived and status_value != "archived"
    by = " ".join(str(unarchive_by or "").split())
    reason = str(unarchive_reason or "").strip()
    if unarchiving and (not by or not reason):
        return False, "To unarchive this project, give your name and the reason."
    if unarchiving and (len(by) > MAX_UNARCHIVE_TEXT or len(reason) > MAX_UNARCHIVE_TEXT):
        return False, f"Name and reason may have at most {MAX_UNARCHIVE_TEXT} characters."
    status["status"] = status_value
    status["updated_at"] = _now_iso()
    now_local = datetime.now().astimezone().isoformat(timespec="seconds")
    history = status.get("archiveHistory") if isinstance(status.get("archiveHistory"), list) else []
    if status_value == "archived" and not was_archived:
        status["archivedAt"] = now_local
        status.pop("unarchivedAt", None)
        history.append({"action": "archived", "at": now_local, **(context or {})})
        status["archiveHistory"] = history
    elif unarchiving:
        status.pop("archivedAt", None)
        status["unarchivedAt"] = now_local
        history.append({"action": "unarchived", "at": now_local, "by": by, "reason": reason, "newStatus": status_value})
        status["archiveHistory"] = history
        context = {**(context or {}), "unarchivedBy": by, "reason": reason}
    action = ("archive_project" if status_value == "archived" and not was_archived
              else "unarchive_project" if was_archived and status_value != "archived"
              else "update_project_status")

    try:
        project_store.save_json_tracked(project_path, _status_path(project_path), status, action=action,
                                        context=context, allow_archived=True)
    except Exception as e:
        return False, str(e)

    plan_dir = os.path.join(project_path, "Plan")
    latest_plan = _latest_plan_file(plan_dir)
    if latest_plan:
        try:
            with open(latest_plan, "r", encoding="utf-8") as f:
                plan_data = json.load(f)
            meta = plan_data.get("meta") or {}
            if not isinstance(meta, dict):
                meta = {}
            meta["status"] = status_value
            plan_data["meta"] = meta
            project_store.save_json_tracked(project_path, latest_plan, plan_data, action="update_project_status (plan meta.status)",
                                            allow_archived=True)
        except Exception:
            pass

    return True, status

def open_folder(path):
    """Open a folder using platform-specific file explorer integration."""
    if not path or not os.path.exists(path):
        return False, "Path not found"

    try:
        if sys.platform.startswith("win"):
            os.startfile(path)  # type: ignore[attr-defined]
            return True, "Opened in file explorer"
        if sys.platform == "darwin":
            subprocess.Popen(["open", path])
            return True, "Opened in Finder"
        subprocess.Popen(["xdg-open", path])
        return True, "Opened in file manager"
    except Exception as exc:
        return False, str(exc)

def select_folder_dialog(initial_dir=None):
    """Show the operating system's folder dialog (see modules/folder_dialog.py).

    Returns the chosen folder, "" when the user cancels, None when no dialog
    can be shown on this computer.
    """
    from modules import folder_dialog

    try:
        return folder_dialog.choose_folder(initial_dir)
    except folder_dialog.FolderDialogUnavailable as e:
        print(f"Dialog Error: {e}")
        return None

def select_file_dialog(initial_dir):
    """Opens a file dialog starting at a specific directory."""
    try:
        # We pass the directory into the script carefully
        clean_dir = initial_dir.replace('"', '\\"') # Escape quotes for safety
        script = (
            "import tkinter as tk; "
            "from tkinter import filedialog; "
            "root = tk.Tk(); "
            "root.withdraw(); "
            "root.attributes('-topmost', True); "
            f"path = filedialog.askopenfilename(initialdir='{clean_dir}', title='Load Experiment Plan', filetypes=[('JSON Files', '*.json')]); "
            "print(path)"
        )
        result = subprocess.run([sys.executable, "-c", script], capture_output=True, text=True, check=True)
        return result.stdout.strip()
    except Exception as e:
        print(f"File Dialog Error: {e}")
        return None

def initialize_project_structure(base_path):
    """
    Creates the PhD project folder hierarchy.
    Missing folders are created (also when an existing project is opened);
    existing folders and files are never changed.
    """
    if not base_path or not os.path.exists(base_path): return False, "Invalid path"

    # Primary project folders
    folders = ["Plan", "Raw_Data", "Clean_Data", "CFD_Data", "aiChat", "Reports", "Literature", "Procedures"]

    # Subfolders: literature by type; procedures for the campaign's safety
    # documents (risk assessment and method statements, appendices, SOPs) and
    # other procedures that are not specific to the campaign.
    sub_resources = [
        os.path.join("Literature", "Books"), os.path.join("Literature", "Papers"), os.path.join("Literature", "Standards"),
        os.path.join("Procedures", "RAMS"), os.path.join("Procedures", "RAMS-Appendices"), os.path.join("Procedures", "SOPs"),
        os.path.join("Procedures", "Other-Procedures"),
    ]
    # Reference diagrams of the campaign, one folder per tab (modules/diagrams.py).
    from modules import diagrams
    sub_resources += diagrams.standard_folders()
    
    all_targets = folders + sub_resources
    created = []
    
    try:
        for f in all_targets:
            path = os.path.join(base_path, f)
            if not os.path.exists(path):
                os.makedirs(path)
                created.append(f)
        write_project_marker(base_path)
        ensure_project_status(base_path)
        return True, f"Project Initialized. Folders created: {', '.join(created)}"
    except Exception as e:
        return False, str(e)

def create_project_structure(parent_path, project_name):
    """Create a new project folder and initialize required structure."""
    if not parent_path or not os.path.exists(parent_path):
        return False, "Invalid parent path", None
    if not project_name:
        return False, "Invalid project name", None

    project_path = os.path.join(parent_path, project_name)
    if os.path.exists(project_path):
        return False, "Project folder already exists", project_path

    try:
        os.makedirs(project_path)
    except Exception as e:
        return False, str(e), None

    success, msg = initialize_project_structure(project_path)
    if success:
        # New projects start with their own editable checklist (EXDA template).
        from modules import checklist_definition, project_store
        project_store.write_json_atomic(checklist_definition.checklist_path(project_path),
                                        checklist_definition.NEW_PROJECT_TEMPLATE)
    return success, msg, project_path

def rename_project(project_path, new_project_name):
    """Rename an existing project folder within the same parent directory."""
    resolved_path, err = resolve_project_path(project_path, require_project_folder=True)
    if err:
        return False, err, None

    safe_name = sanitize_filename(new_project_name)
    if not safe_name:
        return False, "Invalid new project name", None

    current_name = os.path.basename(resolved_path.rstrip(os.sep))
    if safe_name == current_name:
        return False, "New project name is the same as current name", resolved_path

    parent_dir = os.path.dirname(resolved_path)
    target_path = os.path.join(parent_dir, safe_name)
    if os.path.exists(target_path):
        return False, "A project with that name already exists", target_path

    try:
        os.rename(resolved_path, target_path)
    except Exception as e:
        return False, str(e), None

    status = read_project_status(target_path) or ensure_project_status(target_path)
    if isinstance(status, dict):
        status["project_name"] = safe_name
        status["project_path"] = target_path
        status["updated_at"] = _now_iso()
        try:
            project_store.save_json_tracked(target_path, _status_path(target_path), status, action="project_status")
        except Exception:
            pass

    return True, "Project renamed successfully", target_path

def _tree_copy_stats(base_path):
    """Return basic recursive stats used to verify a project folder copy."""
    stats = {"files": 0, "dirs": 0, "bytes": 0}
    for root, dirs, files in os.walk(base_path):
        stats["dirs"] += len(dirs)
        for filename in files:
            full_path = os.path.join(root, filename)
            try:
                stats["files"] += 1
                stats["bytes"] += os.path.getsize(full_path)
            except OSError:
                return None
    return stats

def copy_project(project_path, new_project_name):
    """Create a full copy of a project folder as a sibling directory."""
    resolved_path, err = resolve_project_path(project_path, require_project_folder=True)
    if err:
        return False, err, None

    safe_name = sanitize_filename(new_project_name)
    if not safe_name:
        return False, "Invalid project copy name", None

    source_name = os.path.basename(resolved_path.rstrip(os.sep))
    if safe_name == source_name:
        return False, "Copy name must be different from source project", None

    parent_dir = os.path.dirname(resolved_path)
    target_path = os.path.join(parent_dir, safe_name)
    if os.path.exists(target_path):
        return False, "A project with that name already exists", target_path

    source_stats = _tree_copy_stats(resolved_path)
    if source_stats is None:
        return False, "Could not inspect source project before copying", None

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S%f")
    temp_path = os.path.join(parent_dir, f".{safe_name}.copying-{stamp}")

    try:
        shutil.copytree(resolved_path, temp_path)
        target_stats = _tree_copy_stats(temp_path)
        if target_stats != source_stats:
            shutil.rmtree(temp_path, ignore_errors=True)
            return False, (
                "Project copy verification failed. "
                f"Source: {source_stats['files']} files / {source_stats['bytes']} bytes; "
                f"copy: {(target_stats or {}).get('files', 0)} files / {(target_stats or {}).get('bytes', 0)} bytes."
            ), None
        os.rename(temp_path, target_path)
    except Exception as e:
        if os.path.exists(temp_path):
            shutil.rmtree(temp_path, ignore_errors=True)
        return False, str(e), None

    status = read_project_status(target_path) or ensure_project_status(target_path)
    if isinstance(status, dict):
        status["project_name"] = safe_name
        status["project_path"] = target_path
        status["created_at"] = _now_iso()
        status["updated_at"] = status["created_at"]
        status["last_opened_at"] = status["created_at"]
        try:
            project_store.save_json_tracked(target_path, _status_path(target_path), status, action="project_status")
        except Exception:
            pass

    return True, "Project copied successfully", target_path

def save_plan_to_project(project_path, filename, content, expected_version=None):
    """Write plan content into the project's Plan directory."""
    resolved_path, err = resolve_project_path(project_path)
    if err:
        return False, err
    safe_name = sanitize_filename(filename)
    if not safe_name:
        return False, "Invalid filename"
    target_dir = os.path.join(resolved_path, "Plan")
    if not os.path.exists(target_dir):
        os.makedirs(target_dir)
    full_path = os.path.join(target_dir, safe_name)
    if not is_path_within(target_dir, full_path):
        return False, "Invalid filename"
    try:
        project_store.save_text_tracked(resolved_path, full_path, content, action="save_plan",
                                        expected_version=expected_version)
        return True, full_path
    except project_store.StoreConflict:
        raise
    except Exception as e:
        return False, str(e)
