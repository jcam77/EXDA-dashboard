"""Reference diagrams belong to the project (Diagrams/<tab>/), not to the app:
listing, adding (never replacing), and exports that use only the project's files.

Temporary folders only.
"""

import csv
import io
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
from modules import diagrams, project_manager  # noqa: E402

try:
    import fitz  # noqa: E402
except Exception:  # pragma: no cover
    fitz = None

# A real 1x1 PNG (made with PyMuPDF when available).
PNG_1PX = (fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 1, 1), False).tobytes("png") if fitz
           else b"\x89PNG\r\n\x1a\n")


def make_pdf(path, pages):
    doc = fitz.open()
    for index in range(pages):
        page = doc.new_page(width=300, height=200)
        page.insert_text((20, 40), f"Diagram page {index + 1}")
    doc.save(str(path))
    doc.close()


class DiagramsTests(unittest.TestCase):
    def setUp(self):
        self.client = flask_app.test_client()
        self.base = Path(tempfile.mkdtemp(prefix="exda_diagrams_test_"))
        self.root = self.base / "Campaign"
        (self.root / "Plan").mkdir(parents=True)
        ok, _msg = project_manager.initialize_project_structure(str(self.root))
        self.assertTrue(ok)
        self.daq = self.root / "Diagrams" / "DAQ"

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def listing(self, section="daq"):
        return self.client.get("/list_diagrams", query_string={"projectPath": str(self.root), "section": section}).get_json()

    def add(self, name, data, section="daq"):
        return self.client.post("/add_diagram", data={
            "projectPath": str(self.root), "section": section, "file": (io.BytesIO(data), name),
        }, content_type="multipart/form-data")

    def test_every_tab_has_its_folder(self):
        for sub in ("DAQ", "Sensors", "Cameras", "Gas-Mixing"):
            self.assertTrue((self.root / "Diagrams" / sub).is_dir(), sub)

    def test_lists_several_diagrams_in_file_name_order(self):
        (self.daq / "02_Mixture-Sampling.pdf").write_bytes(b"%PDF-1.4")
        (self.daq / "01_measurement-chain.PNG").write_bytes(PNG_1PX)
        (self.daq / "notes.txt").write_text("x")
        (self.daq / "._01_measurement-chain.PNG").write_bytes(b"mac")
        data = self.listing()
        self.assertTrue(data["success"])
        self.assertEqual([d["fileName"] for d in data["diagrams"]], ["01_measurement-chain.PNG", "02_Mixture-Sampling.pdf"])
        self.assertEqual(data["diagrams"][0]["title"], "01_measurement-chain")
        self.assertEqual(data["diagrams"][0]["path"], "Diagrams/DAQ/01_measurement-chain.PNG")
        self.assertEqual(data["diagrams"][1]["kind"], "pdf")
        self.assertEqual(data["ignored"], ["notes.txt"])
        self.assertNotIn("absPath", data["diagrams"][0])

    def test_unknown_section_is_refused(self):
        response = self.client.get("/list_diagrams", query_string={"projectPath": str(self.root), "section": "../Plan"})
        self.assertEqual(response.status_code, 400)

    def test_add_copies_the_file_and_never_replaces_one(self):
        result = self.add("Camera-Layout.png", PNG_1PX, section="cameras").get_json()
        self.assertTrue(result["success"], result)
        target = self.root / "Diagrams" / "Cameras" / "Camera-Layout.png"
        self.assertEqual(target.read_bytes(), PNG_1PX)
        again = self.add("Camera-Layout.png", b"other", section="cameras")
        self.assertEqual(again.status_code, 400)
        self.assertIn("already in Diagrams/Cameras/", again.get_json()["error"])
        self.assertEqual(target.read_bytes(), PNG_1PX)
        log = (self.root / "History" / "change_log.jsonl").read_text(encoding="utf-8")
        self.assertIn('"action": "add_diagram"', log)
        self.assertEqual([p.name for p in target.parent.iterdir()], ["Camera-Layout.png"], "no temporary file left")

    def test_add_refuses_other_types_paths_and_empty_files(self):
        for name, data in (("script.exe", b"x"), ("empty.pdf", b""), ("", b"x")):
            response = self.add(name, data)
            self.assertEqual(response.status_code, 400, name)
        self.assertTrue(self.add("../../escape.pdf", b"%PDF-1.4").get_json()["success"])
        self.assertTrue((self.daq / "escape.pdf").exists(), "folder parts of the name are dropped")
        self.assertFalse((self.base / "escape.pdf").exists())

    def test_add_respects_the_project_lock(self):
        lock = {"instanceId": "someone-else", "user": "colleague", "host": "lab-pc", "pid": 1,
                "heartbeatEpoch": time.time()}
        (self.root / ".exda.lock").write_text(json.dumps(lock), encoding="utf-8")
        self.assertEqual(self.add("chain.pdf", b"%PDF-1.4").status_code, 423)
        self.assertFalse((self.daq / "chain.pdf").exists())

    def export_csv(self, route, extra):
        result = self.client.post(route, json={"projectPath": str(self.root), "format": "csv", **extra}).get_json()
        self.assertTrue(result["success"], result)
        with open(result["path"], encoding="utf-8-sig", newline="") as handle:
            return list(csv.reader(handle))

    def test_exports_name_the_projects_diagrams_or_say_there_are_none(self):
        rows = self.export_csv("/export_daq_artifact", {"daqSystems": []})
        self.assertIn(["Reference Diagram", "None in this project (Diagrams/DAQ/)"], rows)
        self.assertFalse(any("frontend/public" in cell for row in rows for cell in row))
        (self.daq / "01_Chain.pdf").write_bytes(b"%PDF-1.4")
        (self.daq / "02_Sampling.png").write_bytes(PNG_1PX)
        rows = self.export_csv("/export_daq_artifact", {"daqSystems": []})
        self.assertIn(["Reference Diagram", "01_Chain (Diagrams/DAQ/01_Chain.pdf)"], rows)
        self.assertIn(["Reference Diagram", "02_Sampling (Diagrams/DAQ/02_Sampling.png)"], rows)
        for route, extra, folder in (
            ("/export_sensors_mapping_artifact", {"mappingsByGroup": {}}, "Sensors"),
            ("/export_cameras_mapping_artifact", {"mappingsByGroup": {}}, "Cameras"),
            ("/export_gas_mixing_artifact", {"records": []}, "Gas-Mixing"),
        ):
            rows = self.export_csv(route, extra)
            self.assertIn(["Reference Diagram", f"None in this project (Diagrams/{folder}/)"], rows, route)

    @unittest.skipIf(fitz is None, "PyMuPDF not installed")
    def test_pdf_export_shows_every_page_of_every_diagram(self):
        make_pdf(self.daq / "01_Chain.pdf", pages=2)
        (self.daq / "02_Sampling.png").write_bytes(PNG_1PX)
        result = self.client.post("/export_daq_artifact", json={
            "projectPath": str(self.root), "format": "pdf", "daqSystems": []}).get_json()
        self.assertTrue(result["success"], result)
        with fitz.open(result["path"]) as doc:
            texts = [page.get_text() for page in doc]
        diagram_pages = [text for text in texts if "DAQ Reference Diagram" in text]
        self.assertEqual(len(diagram_pages), 3)
        self.assertIn("01_Chain (page 1 of 2)", diagram_pages[0])
        self.assertIn("01_Chain (page 2 of 2)", diagram_pages[1])
        self.assertIn("Source: Diagrams/DAQ/02_Sampling.png", diagram_pages[2])

    @unittest.skipIf(fitz is None, "PyMuPDF not installed")
    def test_a_damaged_diagram_is_reported_in_the_export(self):
        (self.daq / "broken.pdf").write_bytes(b"not a pdf")
        result = self.client.post("/export_daq_artifact", json={
            "projectPath": str(self.root), "format": "pdf", "daqSystems": []}).get_json()
        self.assertTrue(result["success"], result)
        with fitz.open(result["path"]) as doc:
            text = "".join(page.get_text() for page in doc)
        self.assertIn("This diagram could not be shown", text)
        (self.daq / "broken.pdf").unlink()
        (self.daq / "broken.png").write_bytes(b"not an image")
        result = self.client.post("/export_daq_artifact", json={
            "projectPath": str(self.root), "format": "pdf", "daqSystems": []}).get_json()
        with fitz.open(result["path"]) as doc:
            diagram_pages = [page.get_text() for page in doc if "DAQ Reference Diagram" in page.get_text()]
        self.assertEqual(len(diagram_pages), 1, "one page with the message, no empty page")
        self.assertIn("could not be shown", diagram_pages[0])

    def test_the_app_no_longer_ships_project_diagrams(self):
        public = REPO_ROOT / "frontend" / "public"
        for name in ("LU-DBI_MeasurementChain_v001.pdf", "MixtureSampling_Sub-System_000.pdf",
                     "SensorMountingLocation-000.pdf"):
            self.assertFalse((public / name).exists(), name)
        source = (BACKEND_ROOT / "routes" / "state.py").read_text(encoding="utf-8")
        self.assertNotIn("SensorMountingLocation", source)
        self.assertNotIn("MeasurementChain", source)


if __name__ == "__main__":
    unittest.main()
