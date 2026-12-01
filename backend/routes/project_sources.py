"""Other projects to copy setup from (checklist, and later the equipment list).

Read only. Searches the default projects folder, the folders given as
?root=..., and the folder that holds the current project, like the
Project Description suggestions. The current project is left out.
"""

import os

from flask import Blueprint, jsonify, request

from routes.projects import _projects_root_default, find_projects

project_sources_bp = Blueprint("project_sources", __name__)


@project_sources_bp.route('/other_projects', methods=['GET'])
def other_projects():
    current = request.args.get("projectPath") or ""
    current_real = os.path.realpath(current) if current else ""
    roots = [path for path in request.args.getlist("root") if path]
    roots.append(_projects_root_default())
    if current:
        roots.append(os.path.dirname(current_real))
    seen, projects = set(), []
    for root in roots:
        if not os.path.isdir(root):
            continue
        for project_path, group in find_projects(root):
            real = os.path.realpath(project_path)
            if real in seen or real == current_real:
                continue
            seen.add(real)
            projects.append({"name": os.path.basename(project_path), "path": project_path, "group": group or ""})
    projects.sort(key=lambda item: (item["group"].casefold(), item["name"].casefold()))
    return jsonify({"success": True, "projects": projects})
