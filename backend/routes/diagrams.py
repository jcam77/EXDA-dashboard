"""Reference diagram routes (Diagrams/<tab>/), see modules/diagrams.py.

Files are previewed with /project_artifact_file and their folder is opened
with /open_project_item (routes/state.py).
"""

from flask import Blueprint, jsonify, request

from modules import diagrams, project_manager, project_store

diagrams_bp = Blueprint("diagrams", __name__)


def _public(listing):
    """The listing without absolute paths (the browser only needs project-relative ones)."""
    return {**listing, "diagrams": [{k: v for k, v in item.items() if k != "absPath"} for item in listing["diagrams"]]}


@diagrams_bp.route('/list_diagrams', methods=['GET'])
def list_diagrams():
    """Diagrams in Diagrams/<section>/ of a project, in file-name order. Read only."""
    project_root, err = project_manager.resolve_project_path(request.args.get("projectPath"), require_project_folder=True)
    if err:
        return jsonify({"success": False, "error": err}), 400
    try:
        listing = diagrams.list_diagrams(project_root, request.args.get("section") or "")
    except diagrams.DiagramError as exc:
        return jsonify({"success": False, "error": str(exc)}), 400
    return jsonify({"success": True, **_public(listing)})


@diagrams_bp.route('/add_diagram', methods=['POST'])
def add_diagram():
    """Copy an uploaded PDF/PNG/JPG into Diagrams/<section>/. Never replaces a file."""
    project_root, err = project_manager.resolve_project_path(request.form.get("projectPath"), require_project_folder=True)
    if err:
        return jsonify({"success": False, "error": err}), 400
    upload = request.files.get("file")
    if upload is None:
        return jsonify({"success": False, "error": "No file was sent."}), 400
    try:
        added = diagrams.add_diagram(project_root, request.form.get("section") or "", upload.filename, upload.stream)
    except diagrams.DiagramError as exc:
        return jsonify({"success": False, "error": str(exc)}), 400
    except project_store.StoreConflict as exc:
        return jsonify(exc.to_payload()), exc.http_status
    except OSError as exc:
        return jsonify({"success": False, "error": f"Could not add the diagram: {exc}"}), 500
    return jsonify({"success": True, **added})
