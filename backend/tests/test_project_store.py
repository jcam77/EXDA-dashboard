"""EXDA-Check C1: atomic writes, previous versions kept, change log.

Runs in temporary project folders only.
"""

import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPO_ROOT / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import app as flask_app  # noqa: E402
from modules import project_manager, project_store  # noqa: E402


class ProjectStoreTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="exda_store_test_"))
        (self.root / "Reports").mkdir()
        self.file = self.root / "Reports" / "thing.json"

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def log(self):
        path = self.root / "History" / "change_log.jsonl"
        if not path.exists():
            return []
        return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]

    def copies(self):
        folder = self.root / "History" / "Reports__thing.json"
        return sorted(folder.iterdir()) if folder.exists() else []

    def test_first_version_stays_retrievable_and_changes_are_logged(self):
        project_store.save_json_tracked(str(self.root), str(self.file), {"updatedAt": "d1", "p0": "100900", "notes": "test day"})
        first_bytes = self.file.read_bytes()
        for value in ("101000", "101100", "101200"):
            project_store.save_json_tracked(str(self.root), str(self.file), {"updatedAt": "dx", "p0": value, "notes": "test day"})
        copies = self.copies()
        self.assertEqual(len(copies), 3)
        self.assertEqual(copies[0].read_bytes(), first_bytes)
        entries = self.log()
        self.assertEqual([e["kind"] for e in entries], ["created", "modified", "modified", "modified"])
        self.assertEqual(entries[1]["changes"], [{"path": "p0", "kind": "changed", "old": "100900", "new": "101000"}])
        self.assertTrue(entries[1]["historyCopy"].startswith("History/Reports__thing.json/"))
        self.assertIn("user", entries[1])
        self.assertIn("host", entries[1])

    def test_identical_or_bookkeeping_only_saves_add_nothing(self):
        project_store.save_json_tracked(str(self.root), str(self.file), {"updatedAt": "d1", "a": 1})
        project_store.save_json_tracked(str(self.root), str(self.file), {"updatedAt": "d1", "a": 1})
        project_store.save_json_tracked(str(self.root), str(self.file), {"updatedAt": "d2", "a": 1})
        self.assertEqual(self.copies(), [])
        self.assertEqual(len(self.log()), 1)
        self.assertEqual(json.loads(self.file.read_text())["updatedAt"], "d2")

    def test_list_items_matched_by_name(self):
        old = {"experiments": [{"name": "G01-01", "meta": {"p0": "1"}}, {"name": "G01-02", "meta": {"p0": "2"}}]}
        new = {"experiments": [{"name": "G01-02", "meta": {"p0": "2"}}, {"name": "G01-01", "meta": {"p0": "9"}}]}
        changes = project_store.diff_values(old, new)
        self.assertEqual([(c["path"], c["old"], c["new"]) for c in changes],
                         [("experiments[name=G01-01].meta.p0", "1", "9")])

    def test_atomic_write_leaves_no_temp_files_and_keeps_old_on_failure(self):
        project_store.write_json_atomic(str(self.file), {"a": 1})
        with self.assertRaises(TypeError):
            project_store.write_json_atomic(str(self.file), {"a": object()})
        self.assertEqual(json.loads(self.file.read_text()), {"a": 1})
        self.assertEqual([p.name for p in self.file.parent.iterdir()], ["thing.json"])

    def test_unreadable_json_file_is_never_replaced(self):
        # A damaged or half-synced file is left exactly as it is: a page that
        # could not load it would otherwise save an empty version over it.
        for damaged in ('{"truncated": ', "", "   \n"):
            self.file.write_text(damaged, encoding="utf-8")
            with self.assertRaises(project_store.UnreadableFileError) as caught:
                project_store.save_json_tracked(str(self.root), str(self.file), {"a": 1}, expected_version=None)
            self.assertIn("Reports/thing.json cannot be read", str(caught.exception))
            self.assertEqual(caught.exception.http_status, 409)
            self.assertTrue(caught.exception.to_payload()["unreadableFile"])
            self.assertEqual(self.file.read_text(encoding="utf-8"), damaged)
        self.assertEqual(self.copies(), [])
        self.assertEqual(self.log(), [])

    def test_unreadable_check_applies_to_json_files_only(self):
        notes = self.root / "Reports" / "notes.txt"
        notes.write_text("not json", encoding="utf-8")
        project_store.save_text_tracked(str(self.root), str(notes), "new text")
        self.assertEqual(notes.read_text(encoding="utf-8"), "new text")


class EndpointHistoryTests(unittest.TestCase):
    def setUp(self):
        self.client = flask_app.test_client()
        self.root = Path(tempfile.mkdtemp(prefix="exda_store_ep_"))
        for folder in ("Plan", "Reports", "Raw_Data"):
            (self.root / folder).mkdir()
        project_manager.write_project_marker(str(self.root))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def test_every_project_file_save_keeps_history(self):
        def post(route, body):
            response = self.client.post(route, json={"projectPath": str(self.root), **body})
            self.assertEqual(response.status_code, 200, response.get_data(as_text=True))

        sensor = {"id": "P1", "channel": "A1", "location": "wall"}
        for location in ("wall", "roof"):
            post("/save_sensors_mapping", {"mappingsByGroup": {"G01": [{**sensor, "location": location}]}})
            post("/save_daq_systems", {"daqSystems": [{"id": "DAQ-1", "notes": location}]})
            post("/save_checklist_state", {"checklistState": {"leak_check": location == "roof"}})
            plan = {"planName": "P", "meta": {}, "experiments": [{"name": "R-01", "meta": {"p0": location}}]}
            post("/save_plan", {"filename": "Experiment_Plan_v000.json", "content": json.dumps(plan)})

        history = self.root / "History"
        names = sorted(p.name for p in history.iterdir() if p.is_dir())
        self.assertEqual(names, [
            "Plan__Experiment_Plan_v000.json",
            "Reports__checklist_state.json",
            "Reports__daq_systems.json",
            "Reports__sensors_mapping.json",
        ])
        entries = [json.loads(l) for l in (history / "change_log.jsonl").read_text(encoding="utf-8").splitlines()]
        plan_change = [e for e in entries if e["file"] == "Plan/Experiment_Plan_v000.json" and e["kind"] == "modified"][0]
        self.assertEqual(plan_change["changes"][0]["path"], "experiments[name=R-01].meta.p0")
        self.assertEqual((plan_change["changes"][0]["old"], plan_change["changes"][0]["new"]), ("wall", "roof"))
        leftovers = [n for n in os.listdir(self.root / "Reports") if n.startswith(".tmp_")]
        self.assertEqual(leftovers, [])

    def test_damaged_plan_is_reported_at_open_and_never_saved_over(self):
        plan = self.root / "Plan" / "Experiment_Plan_v000.json"
        plan.write_text('{"planName": "P", "experiments": [{"name": "R-01"', encoding="utf-8")
        state = self.client.get("/get_project_state", query_string={"projectPath": str(self.root)}).get_json()
        self.assertTrue(state["success"])
        self.assertIsNone(state["plan"])
        self.assertEqual([p["file"] for p in state["planProblems"]], ["Plan/Experiment_Plan_v000.json"])
        self.assertIsNone(state["checklistProblem"])

        empty = {"planName": "Experiment_Plan_v000", "meta": {}, "experiments": []}
        response = self.client.post("/save_plan", json={
            "projectPath": str(self.root), "filename": "Experiment_Plan_v000.json", "content": json.dumps(empty),
        })
        self.assertEqual(response.status_code, 409)
        self.assertTrue(response.get_json()["unreadableFile"])
        self.assertTrue(plan.read_text(encoding="utf-8").startswith('{"planName": "P", "experiments": [{"name"'))

    def test_damaged_checklist_ticks_are_reported_and_kept(self):
        ticks = self.root / "Reports" / "checklist_state.json"
        ticks.write_text('{"checklistState": {"a": tru', encoding="utf-8")
        state = self.client.get("/get_project_state", query_string={"projectPath": str(self.root)}).get_json()
        self.assertEqual(state["checklistProblem"]["file"], "Reports/checklist_state.json")
        self.assertEqual(state["planProblems"], [])
        response = self.client.post("/save_checklist_state", json={
            "projectPath": str(self.root), "checklistState": {}, "baseVersion": state["checklistVersion"],
        })
        self.assertEqual(response.status_code, 409)
        self.assertEqual(ticks.read_text(encoding="utf-8"), '{"checklistState": {"a": tru')

    def test_readable_plan_opens_without_problems(self):
        plan = {"planName": "P", "meta": {}, "experiments": [{"name": "R-01"}]}
        (self.root / "Plan" / "Experiment_Plan_v000.json").write_text("\ufeff" + json.dumps(plan), encoding="utf-8")
        state = self.client.get("/get_project_state", query_string={"projectPath": str(self.root)}).get_json()
        self.assertEqual(state["plan"]["experiments"][0]["name"], "R-01")  # a byte-order mark is fine
        self.assertEqual(state["planProblems"], [])


class ArchiveProjectTests(unittest.TestCase):
    def setUp(self):
        self.client = flask_app.test_client()
        self.parent = Path(tempfile.mkdtemp(prefix="exda_archive_"))

    def tearDown(self):
        shutil.rmtree(self.parent, ignore_errors=True)

    def archive(self, path):
        return self.client.post("/delete_project", json={"projectPath": str(path)})

    def test_only_project_folders_are_archived(self):
        group = self.parent / "Group-Folder"
        (group / "Some-Project").mkdir(parents=True)
        response = self.archive(group)
        self.assertNotEqual(response.status_code, 200)
        self.assertIn("Only an EXDA project folder", response.get_json()["error"])
        self.assertTrue(group.is_dir())
        self.assertFalse((self.parent / ".trash").exists())

    def test_project_is_archived(self):
        ok, _msg, project = project_manager.create_project_structure(str(self.parent), "Demo-Project")
        self.assertTrue(ok)
        response = self.archive(project)
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertFalse(Path(project).exists())
        self.assertEqual(len(list((self.parent / ".trash").iterdir())), 1)

    def test_project_open_for_editing_elsewhere_is_not_archived(self):
        ok, _msg, project = project_manager.create_project_structure(str(self.parent), "Open-Project")
        self.assertTrue(ok)
        lock = {"instanceId": "another-app", "clientId": "w1", "user": "colleague", "host": "other-pc",
                "pid": 1, "acquiredAt": "2026-12-02T08:00:00+00:00", "heartbeatEpoch": time.time()}
        (Path(project) / project_store.LOCK_FILENAME).write_text(json.dumps(lock), encoding="utf-8")
        response = self.archive(project)
        self.assertEqual(response.status_code, 423)
        self.assertTrue(Path(project).is_dir())


if __name__ == "__main__":
    unittest.main()
