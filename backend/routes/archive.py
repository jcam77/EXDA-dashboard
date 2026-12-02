"""Archive check (roadmap 9f): what is still missing before a project is
archived. Read-only; archiving itself goes through /update_project_status."""

from flask import Blueprint, jsonify, request

from modules import archive_check, project_manager
from routes.state import _sanitize_export_stem

archive_bp = Blueprint("archive", __name__)


@archive_bp.route('/archive_check', methods=['GET'])
def get_archive_check():
    project_root, err = project_manager.resolve_project_path(request.args.get("projectPath"), require_project_folder=True)
    if err:
        return jsonify({"success": False, "error": err}), 400
    try:
        result = archive_check.check(project_root, _sanitize_export_stem)
    except Exception as exc:
        return jsonify({"success": False, "error": f"Archive check failed: {exc}"}), 500
    return jsonify({"success": True, **result})
