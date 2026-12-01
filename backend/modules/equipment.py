"""Equipment & Setup list of a project (Reports/equipment.json).

What to bring and set up for a campaign: instruments, cables and adapters,
tools, consumables. Unlike the safety checks (done before each test and
reset), the list is checked once per campaign or trip, so its ticks are kept
in the same file and are never reset with the safety checklist.

- Normal mode: one tick per item ("ready").
- Travel mode (per project): three ticks, packed / on site / returned, so
  nothing is left behind abroad. Switching keeps all ticks.
- A project has no list until someone starts one (standard groups, or a copy
  from another project); EXDA never writes the file by itself.
"""

from __future__ import annotations

import json
import os
import re

EQUIPMENT_FILENAME = "equipment.json"
SCHEMA = "exda-equipment/1"
TICKS = ("ready", "packed", "onSite", "returned")
TRAVEL_TICKS = ("packed", "onSite", "returned")
ICONS = ("gauge", "plug", "camera", "flask", "zap", "wrench", "hard-drive", "package", "list-checks")
DEFAULT_ICON = "package"

# Starting groups (no items: the items depend on the campaign).
STANDARD_GROUPS = (
    {"id": "daq-sensors", "title": "DAQ & Sensors", "icon": "gauge"},
    {"id": "cables-power", "title": "Cables, Power & Adapters", "icon": "plug"},
    {"id": "cameras-lighting", "title": "Cameras & Lighting", "icon": "camera"},
    {"id": "gas-supply", "title": "Gas Supply & Mixing", "icon": "flask"},
    {"id": "ignition-trigger", "title": "Ignition & Trigger", "icon": "zap"},
    {"id": "tools-consumables", "title": "Tools & Consumables", "icon": "wrench"},
    {"id": "data-documents", "title": "Data & Documents", "icon": "hard-drive"},
)

MAX_GROUPS = 30
MAX_ITEMS_PER_GROUP = 200
MAX_TITLE = 120
MAX_TEXT = 200
MAX_QUANTITY = 30
MAX_NOTE = 300
_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


class EquipmentError(ValueError):
    pass


def equipment_path(project_root):
    return os.path.join(project_root, "Reports", EQUIPMENT_FILENAME)


def standard_groups():
    return [{**group, "items": []} for group in STANDARD_GROUPS]


def _text(value, what, limit, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise EquipmentError(f"{what} must be text.")
    text = value.strip()
    if required and not text:
        raise EquipmentError(f"{what} is empty.")
    if len(text) > limit:
        raise EquipmentError(f"{what} is too long (at most {limit} characters).")
    return text


def validate(data):
    """A clean copy of an equipment list, or EquipmentError with a readable message."""
    if not isinstance(data, dict):
        raise EquipmentError("The equipment list must be an object.")
    groups_in = data.get("groups")
    if not isinstance(groups_in, list):
        raise EquipmentError("The equipment list has no list of groups.")
    if len(groups_in) > MAX_GROUPS:
        raise EquipmentError(f"At most {MAX_GROUPS} groups are allowed.")
    ids = set()

    def _id(value, what):
        text = str(value or "")
        if not _ID_RE.match(text) or text in ids:
            raise EquipmentError(f"{what} has an invalid or repeated id.")
        ids.add(text)
        return text

    groups = []
    for g_index, group in enumerate(groups_in, start=1):
        if not isinstance(group, dict):
            raise EquipmentError(f"Group {g_index} is not valid.")
        title = _text(group.get("title"), f"The name of group {g_index}", MAX_TITLE, required=True)
        icon = group.get("icon") if group.get("icon") in ICONS else DEFAULT_ICON
        items_in = group.get("items") or []
        if not isinstance(items_in, list):
            raise EquipmentError(f'The items of "{title}" must be a list.')
        if len(items_in) > MAX_ITEMS_PER_GROUP:
            raise EquipmentError(f'"{title}" has too many items (at most {MAX_ITEMS_PER_GROUP}).')
        items = []
        for i_index, item in enumerate(items_in, start=1):
            if not isinstance(item, dict):
                raise EquipmentError(f'Item {g_index}.{i_index} is not valid.')
            clean = {
                "id": _id(item.get("id"), f"Item {g_index}.{i_index}"),
                "text": _text(item.get("text"), f"Item {g_index}.{i_index}", MAX_TEXT, required=True),
                "quantity": _text(item.get("quantity"), f"The quantity of item {g_index}.{i_index}", MAX_QUANTITY),
                "note": _text(item.get("note"), f"The note of item {g_index}.{i_index}", MAX_NOTE),
            }
            for tick in TICKS:
                clean[tick] = bool(item.get(tick))
            items.append(clean)
        groups.append({"id": _id(group.get("id"), f"Group {g_index}"), "title": title, "icon": icon, "items": items})
    return {"schema": SCHEMA, "travelMode": bool(data.get("travelMode")), "groups": groups}


def load(project_root):
    """{'equipment': list or None, 'path'}. A damaged file raises EquipmentError (reported, never replaced)."""
    path = equipment_path(project_root)
    if not os.path.exists(path):
        return {"equipment": None, "path": path}
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError) as exc:
        raise EquipmentError(f"Reports/{EQUIPMENT_FILENAME} cannot be read: {exc}") from exc
    if not isinstance(data, dict) or data.get("schema") != SCHEMA:
        raise EquipmentError(f"Reports/{EQUIPMENT_FILENAME} is not an EXDA equipment list.")
    try:
        return {"equipment": validate(data), "path": path}
    except EquipmentError as exc:
        raise EquipmentError(f"Reports/{EQUIPMENT_FILENAME} is damaged: {exc}") from exc


def load_quietly(project_root):
    try:
        return load(project_root)["equipment"]
    except EquipmentError:
        return None


def counts(equipment):
    """{'items', 'ready', 'packed', 'onSite', 'returned'} for progress and reports."""
    out = {"items": 0, **{tick: 0 for tick in TICKS}}
    for group in (equipment or {}).get("groups") or []:
        for item in group.get("items") or []:
            out["items"] += 1
            for tick in TICKS:
                out[tick] += 1 if item.get(tick) else 0
    return out


def export_rows(equipment):
    """Rows for the Metadata Report, in the list's order."""
    rows = []
    for group in (equipment or {}).get("groups") or []:
        for item in group.get("items") or []:
            rows.append({
                "group": group.get("title", ""),
                "item": item.get("text", ""),
                "quantity": item.get("quantity", ""),
                "note": item.get("note", ""),
                **{tick: "Yes" if item.get(tick) else "No" for tick in TICKS},
            })
    return rows
