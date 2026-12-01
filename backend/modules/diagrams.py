"""Reference diagrams of a project (Diagrams/<tab>/).

Each tab with setup information has its own folder, so the diagrams belong to
the campaign, not to the app (for example the measurement chain used, the
sensor mounting positions, a camera layout to repeat):

    Diagrams/DAQ/  Diagrams/Sensors/  Diagrams/Cameras/  Diagrams/Gas-Mixing/

A folder can hold several diagrams (PDF, PNG, JPG). They are listed and
exported in file-name order, so a number at the start of the name sets the
order. Adding a file copies it in under its own name and never replaces an
existing file. Nothing here renames or deletes files.
"""

from __future__ import annotations

import os
import re
import tempfile
from datetime import datetime, timezone

from modules import procedures, project_store

DIAGRAMS_FOLDER = "Diagrams"
# key used by the app -> (subfolder, label)
SECTIONS = {
    "daq": ("DAQ", "DAQ Systems"),
    "sensors": ("Sensors", "Sensors Mapping"),
    "cameras": ("Cameras", "Cameras Mapping"),
    "gas_mixing": ("Gas-Mixing", "Gas Mixing"),
}
ALLOWED_EXTENSIONS = (".pdf", ".png", ".jpg", ".jpeg")
MAX_FILE_BYTES = 50 * 1024 * 1024
_UNSAFE_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


class DiagramError(ValueError):
    pass


def standard_folders():
    """Relative folders created for every project (see project_manager)."""
    return [DIAGRAMS_FOLDER] + [os.path.join(DIAGRAMS_FOLDER, sub) for sub, _label in SECTIONS.values()]


def _section(key):
    if key not in SECTIONS:
        raise DiagramError(f"Unknown diagram section: {key}")
    return SECTIONS[key]


def folder_rel(key):
    """'Diagrams/DAQ' (always with '/')."""
    return f"{DIAGRAMS_FOLDER}/{_section(key)[0]}"


def list_diagrams(project_root, key):
    """Diagrams in Diagrams/<tab>/, in file-name order.

    Returns {"folder", "exists", "diagrams": [...], "ignored": [names of other files]}.
    Each diagram: title (name without extension), fileName, path (relative,
    '/'), absPath, format, previewable, sizeBytes, modified.
    """
    rel = folder_rel(key)
    base = os.path.join(project_root, *rel.split("/"))
    if not os.path.isdir(base):
        return {"folder": rel, "exists": False, "diagrams": [], "ignored": []}
    diagrams, ignored = [], []
    for name in sorted(os.listdir(base), key=str.casefold):
        full = os.path.join(base, name)
        if procedures.is_hidden_name(name) or not os.path.isfile(full):
            continue
        stem, ext = os.path.splitext(name)
        if ext.lower() not in ALLOWED_EXTENSIONS:
            ignored.append(name)
            continue
        stat = os.stat(full)
        diagrams.append({
            "title": stem,
            "fileName": name,
            "path": f"{rel}/{name}",
            "absPath": full,
            "format": ext.lstrip(".").upper(),
            "kind": "pdf" if ext.lower() == ".pdf" else "image",
            "previewable": True,
            "sizeBytes": stat.st_size,
            "modified": datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat(timespec="seconds"),
        })
    return {"folder": rel, "exists": True, "diagrams": diagrams, "ignored": ignored}


def clean_file_name(name):
    """A safe file name (no folders), keeping the user's name; raises DiagramError."""
    base = os.path.basename(str(name or "").replace("\\", "/")).strip()
    base = _UNSAFE_CHARS.sub("_", base)
    if not base or base in {".", ".."} or procedures.is_hidden_name(base):
        raise DiagramError("The file needs a name.")
    if os.path.splitext(base)[1].lower() not in ALLOWED_EXTENSIONS:
        raise DiagramError("Only PDF, PNG and JPG files can be added as diagrams.")
    if len(base) > 180:
        raise DiagramError("The file name is too long (at most 180 characters).")
    return base


def add_diagram(project_root, key, file_name, stream):
    """Copy an uploaded file into Diagrams/<tab>/ under its own name.

    Never replaces a file: a name that exists already is refused. Respects the
    project lock and writes an entry to History/change_log.jsonl.
    """
    name = clean_file_name(file_name)
    rel_folder = folder_rel(key)
    folder = os.path.join(project_root, *rel_folder.split("/"))
    project_store.assert_can_write(project_root)
    os.makedirs(folder, exist_ok=True)
    target = os.path.join(folder, name)
    if os.path.exists(target):
        raise DiagramError(f'"{name}" is already in {rel_folder}/. Rename the file to add it as another diagram.')

    fd, tmp = tempfile.mkstemp(prefix=".exda-upload-", dir=folder)
    size = 0
    try:
        with os.fdopen(fd, "wb") as handle:
            while True:
                chunk = stream.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > MAX_FILE_BYTES:
                    raise DiagramError(f"The file is larger than {MAX_FILE_BYTES // (1024 * 1024)} MB.")
                handle.write(chunk)
            handle.flush()
            os.fsync(handle.fileno())
        if size == 0:
            raise DiagramError("The file is empty.")
        if os.path.exists(target):  # added by someone else meanwhile
            raise DiagramError(f'"{name}" is already in {rel_folder}/.')
        os.replace(tmp, target)
    except BaseException:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise

    project_store.append_change_log(project_root, {
        "file": f"{rel_folder}/{name}",
        "action": "add_diagram",
        "kind": "created",
        "historyCopy": None,
        "changeCount": 0,
        "changes": [],
        "sizeBytes": size,
    })
    return {"path": f"{rel_folder}/{name}", "fileName": name, "sizeBytes": size}
