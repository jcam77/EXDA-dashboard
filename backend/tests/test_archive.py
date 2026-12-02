"""Archiving closes the campaign (roadmap 9f): the check of reports and runs,
the archive date and history, read-only while archived, and unarchiving only
with a name and a reason. Temporary folders only."""

import json
import shutil
import sys
import tempfile
import time
import unittest
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import app as flask_app  # noqa: E402
from modules import project_manager, project_store  # noqa: E402

COMPLETE = {"h2": "16", "ignition": "Back Wall", "vent": "Thin film", "dataFiles": ["R-01/DAQ-1/a.tpc5"]}


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.parent = Path(tempfile.mkdtemp(prefix="exda_archive_9f_"))
        ok, _msg, root = project_manager.create_project_structure(str(self.parent), "Campaign")
        self.assertTrue(ok)
        self.root = Path(root)
        self.client = flask_app.test_client()
        plan = {"planName": "Experiment_Plan_v000", "meta": {}, "experiments": [
            {"id": 1, "name": "R-01", "done": True, "meta": dict(COMPLETE)},
            {"id": 2, "name": "R-02", "done": False, "meta": {"h2": "18"}},
        ]}
        self.post("/save_plan", {"filename": "Experiment_Plan_v000.json", "content": json.dumps(plan)})
        self.post("/save_daq_systems", {"daqSystems": [{"id": "DAQ-1"}]})

    def tearDown(self):
        shutil.rmtree(self.parent, ignore_errors=True)

    def post(self, route, body, status=200):
        response = self.client.post(route, json={"projectPath": str(self.root), **body})
        self.assertEqual(response.status_code, status, response.get_data(as_text=True))
        return response.get_json()

    def check(self):
        data = self.client.get("/archive_check", query_string={"projectPath": str(self.root)}).get_json()
        self.assertTrue(data["success"])
        return {(r["kind"], r["format"]): r["state"] for r in data["reports"]}, data

    def test_reports_missing_then_ok_then_outdated(self):
        states, data = self.check()
        self.assertEqual(states[("daq", "pdf")], "missing")
        self.assertEqual(states[("plan", "csv")], "missing")
        self.assertEqual(len(data["reports"]), 12)
        self.assertEqual(data["runs"]["open"], ["R-02"])
        self.assertEqual(data["runs"]["missingMetadata"], ["R-02"])

        time.sleep(1.1)  # export names have one-second resolution
        self.post("/export_daq_artifact", {"daqSystems": [{"id": "DAQ-1"}], "format": "csv"})
        states, _ = self.check()
        self.assertEqual(states[("daq", "csv")], "ok")
        self.assertEqual(states[("daq", "pdf")], "missing")

        time.sleep(1.1)
        self.post("/save_daq_systems", {"daqSystems": [{"id": "DAQ-1", "notes": "changed after the export"}]})
        states, _ = self.check()
        self.assertEqual(states[("daq", "csv")], "outdated")

    def test_format_updates_do_not_make_a_report_outdated(self):
        time.sleep(1.1)
        self.post("/export_daq_artifact", {"daqSystems": [{"id": "DAQ-1"}], "format": "csv"})
        time.sleep(1.1)
        # A change entry where every change is an empty field added (EXDA format update).
        project_store.append_change_log(str(self.root), {
            "file": "Reports/daq_systems.json", "action": "save_daq_systems", "kind": "modified",
            "changeCount": 1, "changes": [{"path": "daqSystems[id=DAQ-1].owner", "kind": "added", "old": "null", "new": ""}],
        })
        states, _ = self.check()
        self.assertEqual(states[("daq", "csv")], "ok")

    def test_archive_makes_the_project_read_only_until_unarchived_with_name_and_reason(self):
        result = self.post("/update_project_status", {"status": "archived"})
        status = result["status"]
        self.assertEqual(status["status"], "archived")
        self.assertTrue(status["archivedAt"])
        self.assertEqual(status["archiveHistory"][-1]["action"], "archived")
        self.assertIn("DAQ Systems PDF", status["archiveHistory"][-1]["archiveCheck"]["reportsMissing"])

        refused = self.post("/save_daq_systems", {"daqSystems": []}, status=423)
        self.assertTrue(refused["archived"])
        self.post("/export_daq_artifact", {"daqSystems": [{"id": "DAQ-1"}], "format": "csv"})  # exports still allowed

        # Opening the archived project does not rewrite its status file.
        status_file = self.root / "Plan" / "project_status.json"
        before = status_file.read_bytes()
        self.client.get("/get_project_state", query_string={"projectPath": str(self.root)})
        self.assertEqual(status_file.read_bytes(), before)

        missing = self.post("/update_project_status", {"status": "active", "unarchivedBy": "A. Example"}, status=400)
        self.assertIn("name and the reason", missing["error"])
        self.post("/update_project_status", {"status": "active", "reason": "late certificate"}, status=400)

        result = self.post("/update_project_status", {
            "status": "active", "unarchivedBy": "A. Example", "reason": "Late calibration certificate to add",
        })
        status = result["status"]
        self.assertEqual(status["status"], "active")
        self.assertNotIn("archivedAt", status)
        last = status["archiveHistory"][-1]
        self.assertEqual((last["action"], last["by"], last["reason"]), ("unarchived", "A. Example", "Late calibration certificate to add"))
        self.post("/save_daq_systems", {"daqSystems": [{"id": "DAQ-2"}]})  # editable again

        log = [json.loads(line) for line in (self.root / "History" / "change_log.jsonl").read_text(encoding="utf-8").splitlines()]
        actions = [e.get("action") for e in log]
        self.assertIn("archive_project", actions)
        unarchive = [e for e in log if e.get("action") == "unarchive_project"][-1]
        self.assertEqual(unarchive["context"]["unarchivedBy"], "A. Example")

    def test_all_runs_done_without_archiving_stays_editable(self):
        plan = {"planName": "Experiment_Plan_v000", "meta": {}, "experiments": [
            {"id": 1, "name": "R-01", "done": True, "meta": dict(COMPLETE)}]}
        self.post("/save_plan", {"filename": "Experiment_Plan_v000.json", "content": json.dumps(plan)})
        self.assertIsNone(project_store.archived_status(str(self.root)))
        self.post("/save_daq_systems", {"daqSystems": [{"id": "DAQ-3"}]})

    def test_archived_project_can_still_be_deleted(self):
        self.post("/update_project_status", {"status": "archived"})
        self.post("/delete_project", {})
        self.assertFalse(self.root.exists())


if __name__ == "__main__":
    unittest.main()
