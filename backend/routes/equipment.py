"""Equipment & Setup list routes (Reports/equipment.json), see modules/equipment.py."""

import os

from flask import Blueprint, jsonify, request

from modules import equipment, project_manager, project_store
from routes.state import _base_version, _now_display_str, _store_error_response

equipment_bp = Blueprint("equipment", __name__)


@equipment_bp.route('/get_equipment', methods=['GET'])
def get_equipment():
    """The project's equipment list (null when it has none yet), the starting groups and icons."""
    project_root, err = project_manager.resolve_project_path(request.args.get("projectPath"), require_project_folder=True)
    if err:
        return jsonify({"success": False, "error": err}), 400
    try:
        loaded = equipment.load(project_root)
    except equipment.EquipmentError as exc:
        return jsonify({"success": False, "error": str(exc)}), 422
    return jsonify({
        "success": True,
        "equipment": loaded["equipment"],
        "version": project_store.file_version(loaded["path"]),
        "standardGroups": equipment.standard_groups(),
        "icons": list(equipment.ICONS),
    })


@equipment_bp.route('/save_equipment', methods=['POST'])
def save_equipment():
    """Save Reports/equipment.json (version-checked, lock-checked, history kept)."""
    payload = request.json or {}
    project_root, err = project_manager.resolve_project_path(payload.get("projectPath"), require_project_folder=True)
    if err:
        return jsonify({"success": False, "error": err}), 400
    try:
        clean = equipment.validate(payload.get("equipment"))
    except equipment.EquipmentError as exc:
        return jsonify({"success": False, "error": str(exc)}), 400
    path = equipment.equipment_path(project_root)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    try:
        saved = project_store.save_json_tracked(project_root, path,
                                                {**clean, "updatedAt": _now_display_str(include_seconds=True)},
                                                action="save_equipment", expected_version=_base_version(payload))
    except project_store.StoreConflict as exc:
        return _store_error_response(exc)
    except Exception as exc:
        return jsonify({"success": False, "error": f"Could not save the equipment list: {exc}"}), 500
    return jsonify({"success": True, "equipment": clean, "version": saved["version"]})
