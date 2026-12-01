"""Equipment & Setup list (Reports/equipment.json): no file until started,
validation, ticks kept, travel mode, and its section in the Metadata Report.

Temporary folders only.
"""

import csv
import json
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
from modules import equipment, project_manager  # noqa: E402


def sample(travel=False):
    return {"travelMode": travel, "groups": [
        {"id": "cables", "title": "Cables, Power & Adapters", "icon": "plug", "items": [
            {"id": "bnc", "text": "BNC cable 5 m", "quantity": "6", "note": "2 spare", "ready": True},
            {"id": "plug", "text": "Plug adapter EU/UK", "quantity": "", "note": "", "packed": True, "onSite": True},
        ]},
        {"id": "tools", "title": "Tools & Consumables", "icon": "wrench", "items": []},
    ]}


class ValidateTests(unittest.TestCase):
    def test_standard_groups(self):
        titles = [group["title"] for group in equipment.standard_groups()]
        self.assertEqual(titles, ["DAQ & Sensors", "Cables, Power & Adapters", "Cameras & Lighting", "Gas Supply & Mixing",
                                  "Ignition & Trigger", "Tools & Consumables", "Data & Documents"])
        self.assertTrue(all(group["items"] == [] for group in equipment.standard_groups()))

    def test_clean_keeps_ticks_and_fills_missing_ones(self):
        clean = equipment.validate(sample())
        bnc, plug = clean["groups"][0]["items"]
        self.assertEqual((bnc["ready"], bnc["packed"]), (True, False))
        self.assertEqual((plug["packed"], plug["onSite"], plug["returned"]), (True, True, False))
        self.assertFalse(clean["travelMode"])

    def test_refuses_bad_lists(self):
        for bad in (
            {"groups": [{"id": "g", "title": "", "items": []}]},
            {"groups": [{"id": "g", "title": "G", "items": [{"id": "i", "text": ""}]}]},
            {"groups": [{"id": "g", "title": "G", "items": [{"id": "g", "text": "same id as group"}]}]},
            {"groups": "nope"},
        ):
            with self.assertRaises(equipment.EquipmentError, msg=bad):
                equipment.validate(bad)

    def test_counts(self):
        self.assertEqual(equipment.counts(equipment.validate(sample())),
                         {"items": 2, "ready": 1, "packed": 1, "onSite": 1, "returned": 0})


class RouteTests(unittest.TestCase):
    def setUp(self):
        self.client = flask_app.test_client()
        self.base = Path(tempfile.mkdtemp(prefix="exda_equipment_test_"))
        self.root = self.base / "Campaign"
        (self.root / "Plan").mkdir(parents=True)
        project_manager.initialize_project_structure(str(self.root))
        self.file = self.root / "Reports" / "equipment.json"

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def get(self):
        return self.client.get("/get_equipment", query_string={"projectPath": str(self.root)}).get_json()

    def save(self, data, base_version=""):
        return self.client.post("/save_equipment", json={
            "projectPath": str(self.root), "equipment": data, "baseVersion": base_version})

    def test_no_list_until_started_and_opening_writes_nothing(self):
        data = self.get()
        self.assertTrue(data["success"])
        self.assertIsNone(data["equipment"])
        self.assertEqual(len(data["standardGroups"]), 7)
        self.assertFalse(self.file.exists())

    def test_save_tick_and_travel_mode_are_tracked(self):
        first = self.save(sample()).get_json()
        self.assertTrue(first["success"], first)
        ticked = sample(travel=True)
        ticked["groups"][0]["items"][1]["returned"] = True
        second = self.save(ticked, base_version=first["version"]).get_json()
        self.assertTrue(second["success"], second)
        loaded = self.get()["equipment"]
        self.assertTrue(loaded["travelMode"])
        self.assertTrue(loaded["groups"][0]["items"][1]["returned"])
        self.assertTrue(loaded["groups"][0]["items"][0]["ready"], "normal-mode tick kept in travel mode")
        self.assertIn("save_equipment", (self.root / "History" / "change_log.jsonl").read_text(encoding="utf-8"))
        stale = self.save(sample(), base_version=first["version"])
        self.assertEqual(stale.status_code, 409)

    def test_lock_and_damaged_file(self):
        lock = {"instanceId": "someone-else", "user": "colleague", "host": "lab-pc", "pid": 1, "heartbeatEpoch": time.time()}
        (self.root / ".exda.lock").write_text(json.dumps(lock), encoding="utf-8")
        self.assertEqual(self.save(sample()).status_code, 423)
        (self.root / ".exda.lock").unlink()
        self.file.write_text("{broken", encoding="utf-8")
        response = self.client.get("/get_equipment", query_string={"projectPath": str(self.root)})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(self.file.read_text(encoding="utf-8"), "{broken")

    def report_rows(self):
        (self.root / "Plan" / "Experiment_Plan_v000.json").write_text(
            json.dumps({"planName": "Plan", "meta": {}, "experiments": []}), encoding="utf-8")
        result = self.client.post("/export_metadata_report_artifact",
                                  json={"projectPath": str(self.root), "format": "csv"}).get_json()
        self.assertTrue(result["success"], result)
        with open(result["path"], encoding="utf-8-sig", newline="") as handle:
            return list(csv.reader(handle))

    def test_metadata_report_lists_the_equipment(self):
        rows = self.report_rows()
        start = rows.index(["[TAB] Equipment & Setup"])
        self.assertEqual(rows[start + 1], ["-", "No equipment list in this project"])
        self.save(sample(travel=True))
        rows = self.report_rows()
        start = rows.index(["[TAB] Equipment & Setup"])
        self.assertEqual(rows[start + 3], ["Group", "Item", "Quantity", "Note", "Packed", "On Site", "Returned"])
        self.assertEqual(rows[start + 5], ["Cables, Power & Adapters", "Plug adapter EU/UK", "", "", "Yes", "Yes", "No"])
        self.assertLess(start, rows.index(["[TAB] Plan"]))

    def test_metadata_report_pdf_has_an_equipment_page(self):
        try:
            import fitz
        except Exception:
            self.skipTest("PyMuPDF not installed")
        self.save(sample())
        (self.root / "Plan" / "Experiment_Plan_v000.json").write_text(
            json.dumps({"planName": "Plan", "meta": {}, "experiments": []}), encoding="utf-8")
        result = self.client.post("/export_metadata_report_artifact",
                                  json={"projectPath": str(self.root), "format": "pdf"}).get_json()
        with fitz.open(result["path"]) as doc:
            text = doc[2].get_text()
        self.assertIn("Equipment & Setup", text)
        self.assertIn("[x] BNC cable 5 m  x 6  - 2 spare", text)


if __name__ == "__main__":
    unittest.main()
