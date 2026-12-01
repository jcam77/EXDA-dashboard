"""Other projects to copy setup from: listed read-only, current project left out.

Temporary folders only.
"""

import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPO_ROOT / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import app as flask_app  # noqa: E402
from modules import checklist_definition as cd  # noqa: E402
from modules import project_manager  # noqa: E402


class OtherProjectsTests(unittest.TestCase):
    def setUp(self):
        self.client = flask_app.test_client()
        self.base = Path(tempfile.mkdtemp(prefix="exda_sources_test_"))
        self.current = self.base / "Current"
        for name in ("Current", "Campaign-A", "Group/Campaign-B"):
            (self.base / name).parent.mkdir(parents=True, exist_ok=True)
            ok, _msg, _path = project_manager.create_project_structure(str((self.base / name).parent), Path(name).name)
            self.assertTrue(ok, name)
        (self.base / "Not-a-project").mkdir()

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def test_lists_other_projects_and_not_the_current_one(self):
        before = sorted(p.relative_to(self.base).as_posix() for p in self.base.rglob("*"))
        with mock.patch("routes.project_sources._projects_root_default", return_value=str(self.base / "none")):
            data = self.client.get("/other_projects", query_string={
                "projectPath": str(self.current), "root": str(self.base)}).get_json()
        self.assertTrue(data["success"])
        self.assertEqual([(p["group"], p["name"]) for p in data["projects"]],
                         [("", "Campaign-A"), ("Group", "Campaign-B")])
        after = sorted(p.relative_to(self.base).as_posix() for p in self.base.rglob("*"))
        self.assertEqual(before, after, "listing writes nothing")

    def test_new_projects_start_with_the_general_checklist(self):
        data = self.client.get("/get_checklist", query_string={"projectPath": str(self.current)}).get_json()
        self.assertEqual(data["checklist"]["groups"], cd.NEW_PROJECT_TEMPLATE["groups"])


if __name__ == "__main__":
    unittest.main()
