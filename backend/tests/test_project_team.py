"""Project team in the project description: members, roles, days on site, notes,
the file schema, role suggestions and the Metadata Report.

Temporary folders only.
"""

import csv
import json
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
from modules import project_description as pd  # noqa: E402
from modules import project_manager, project_team  # noqa: E402


def member(member_id="m1", name="A. Hansen", **extra):
    return {"id": member_id, "name": name, **extra}


def with_team(members=None, notes=""):
    return {"standard": {}, "extra": [], "team": {"members": members or [], "notes": notes}}


class ValidateTests(unittest.TestCase):
    def test_members_keep_their_order_and_are_cleaned(self):
        clean = project_team.validate({"members": [
            member("b", "  K.  Nielsen ", roles=["Camera operator", "camera operator", " "]),
            member("a", "J. Camacho", organisation=" LU / DBI ", roles=["Test lead", "DAQ operator"]),
        ], "notes": " 2 Jul: swap "})
        self.assertEqual([m["name"] for m in clean["members"]], ["K. Nielsen", "J. Camacho"])
        self.assertEqual(clean["members"][0]["roles"], ["Camera operator"])
        self.assertEqual(clean["members"][1]["organisation"], "LU / DBI")
        self.assertEqual(clean["notes"], "2 Jul: swap")

    def test_a_member_needs_a_name_and_a_unique_id(self):
        for members in (
            [member(name="  ")],
            [member("x"), member("x", "Other")],
            [member("bad id!")],
        ):
            with self.assertRaises(project_team.TeamError, msg=members):
                project_team.validate({"members": members})

    def test_same_name_twice_is_allowed(self):
        clean = project_team.validate({"members": [member("a"), member("b")]})
        self.assertEqual(len(clean["members"]), 2)

    def test_days_must_be_dates_with_present_or_absent(self):
        ok = project_team.validate({"members": [member(days={"2026-07-02": "absent", "2026-06-29": "present"})]})
        self.assertEqual(list(ok["members"][0]["days"]), ["2026-06-29", "2026-07-02"])
        for days in ({"29 Jun": "present"}, {"2026-02-30": "present"}, {"2026-06-29": "maybe"}, ["2026-06-29"]):
            with self.assertRaises(project_team.TeamError, msg=days):
                project_team.validate({"members": [member(days=days)]})

    def test_description_errors_carry_the_team_message(self):
        with self.assertRaisesRegex(pd.DescriptionError, "Team member 1 needs a name"):
            pd.validate(with_team([member(name="")]))


class CampaignDatesTests(unittest.TestCase):
    def test_start_to_deadline_includes_the_set_up_day(self):
        # Week-27 style: Start 29 Jun (set-up), runs 30 Jun - 3 Jul, Deadline 3 Jul.
        experiments = [{"meta": {"plannedDate": day}} for day in ("2026-07-01", "2026-06-30", "2026-07-03", "")]
        dates, source = project_team.campaign_dates(experiments, {"startDate": "2026-06-29", "deadline": "2026-07-03"})
        self.assertEqual(source, "campaign")
        self.assertEqual(dates, ["2026-06-29", "2026-06-30", "2026-07-01", "2026-07-02", "2026-07-03"])

    def test_runs_outside_the_window_are_added(self):
        dates, _ = project_team.campaign_dates([{"meta": {"plannedDate": "2026-07-06"}}],
                                               {"startDate": "2026-06-29", "deadline": "2026-06-30"})
        self.assertEqual(dates, ["2026-06-29", "2026-06-30", "2026-07-06"])

    def test_without_deadline_the_runs_and_the_start_date(self):
        experiments = [{"meta": {"plannedDate": "2026-07-01"}}, {"meta": {}}]
        self.assertEqual(project_team.campaign_dates(experiments, {"startDate": "2026-06-29"}),
                         (["2026-06-29", "2026-07-01"], "runs"))
        self.assertEqual(project_team.campaign_dates(experiments, {}), (["2026-07-01"], "runs"))

    def test_no_dates_or_a_too_long_range(self):
        self.assertEqual(project_team.campaign_dates([], {}), ([], "none"))
        self.assertEqual(project_team.campaign_dates([], {"startDate": "2026-07-03", "deadline": "2026-06-29"}),
                         (["2026-07-03"], "runs"))
        self.assertEqual(project_team.campaign_dates([], {"startDate": "2026-01-01", "deadline": "2026-12-31"}),
                         (["2026-01-01"], "range-too-long"))

    def test_member_days_never_assume_presence(self):
        dates = ["2026-06-29", "2026-06-30", "2026-07-06"]
        days = project_team.member_days(
            {"days": {"2026-06-29": "present", "2026-06-30": "absent", "2026-05-01": "present"}}, dates)
        self.assertEqual(days["present"], ["2026-06-29"])
        self.assertEqual(days["absent"], ["2026-06-30"])
        self.assertEqual(days["unconfirmed"], ["2026-07-06"])
        self.assertEqual(days["other"], ["2026-05-01 (present)"])

    def test_short_day(self):
        self.assertEqual(project_team.short_day("2026-06-29"), "Mon 2026-06-29")


class ResponsibleTests(unittest.TestCase):
    def test_project_leads_first_then_test_leads_with_their_roles(self):
        team = {"members": [
            member("a", "A. Hansen", roles=["Safety officer"]),
            member("b", "K. Nielsen", roles=["test lead"]),
            member("c", "J. Camacho", roles=["Test lead", "Project lead", "DAQ operator"]),
        ]}
        self.assertEqual(project_team.responsible_text(team),
                         "J. Camacho (Project lead, Test lead); K. Nielsen (Test lead)")

    def test_no_lead_gives_empty_text_never_a_made_up_name(self):
        self.assertEqual(project_team.responsible_text({"members": [member(roles=["First aider"])]}), "")
        self.assertEqual(project_team.responsible_text(None), "")


class SchemaTests(unittest.TestCase):
    def test_schema_2_only_with_a_team(self):
        self.assertEqual(pd.validate({})["schema"], pd.SCHEMA)
        self.assertEqual(pd.validate(with_team(notes="visitor on 1 Jul"))["schema"], pd.SCHEMA_WITH_TEAM)
        self.assertEqual(pd.validate(with_team([member()]))["schema"], pd.SCHEMA_WITH_TEAM)


class RouteTests(unittest.TestCase):
    def setUp(self):
        self.client = flask_app.test_client()
        self.base = Path(tempfile.mkdtemp(prefix="exda_team_test_"))
        self.root = self.base / "Campaign"
        (self.root / "Plan").mkdir(parents=True)
        project_manager.write_project_marker(str(self.root))
        self.file = self.root / "Plan" / "project_description.json"

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def save(self, description, root=None, base_version=""):
        return self.client.post("/save_project_description", json={
            "projectPath": str(root or self.root), "description": description, "baseVersion": base_version})

    def test_team_is_saved_reloaded_and_tracked(self):
        team = [member("m1", "J. Camacho", roles=["Test lead"], days={"2026-06-29": "present"}),
                member("m2", "A. Hansen", roles=["Safety officer", "First aider"], days={"2026-06-29": "absent"})]
        saved = self.save(with_team(team, "2 Jul: M. Larsen covered Safety officer.")).get_json()
        self.assertTrue(saved["success"], saved)
        on_disk = json.loads(self.file.read_text(encoding="utf-8"))
        self.assertEqual(on_disk["schema"], pd.SCHEMA_WITH_TEAM)
        data = self.client.get("/get_project_description", query_string={"projectPath": str(self.root)}).get_json()
        self.assertEqual([m["name"] for m in data["description"]["team"]["members"]], ["J. Camacho", "A. Hansen"])
        self.assertEqual(data["description"]["team"]["notes"], "2 Jul: M. Larsen covered Safety officer.")
        self.assertEqual(data["teamRoles"], list(project_team.STANDARD_ROLES))
        # Reorder: the order is data, so it is a tracked change.
        swapped = self.save(with_team(list(reversed(team))), base_version=saved["version"]).get_json()
        self.assertTrue(swapped["success"], swapped)
        self.assertEqual(len(list((self.root / "History" / "Plan__project_description.json").iterdir())), 1)

    def test_old_files_without_team_still_load(self):
        self.file.write_text(json.dumps({"schema": pd.SCHEMA, "standard": {}, "extra": []}), encoding="utf-8")
        data = self.client.get("/get_project_description", query_string={"projectPath": str(self.root)}).get_json()
        self.assertTrue(data["success"], data)
        self.assertEqual(data["description"]["team"], {"members": [], "notes": ""})

    def test_unknown_future_schema_is_refused_not_replaced(self):
        text = json.dumps({"schema": "exda-project-description/9", "standard": {}, "extra": []})
        self.file.write_text(text, encoding="utf-8")
        response = self.client.get("/get_project_description", query_string={"projectPath": str(self.root)})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(self.file.read_text(encoding="utf-8"), text)

    def test_roles_from_other_projects_are_suggested_once_per_project(self):
        for name, roles in (("Other-A", ["Hot-wire vent operator", "Test lead"]), ("Other-B", ["test lead"])):
            other = self.base / name
            (other / "Plan").mkdir(parents=True)
            project_manager.write_project_marker(str(other))
            team = [member("m1", "X", roles=roles), member("m2", "Y", roles=roles)]
            self.assertTrue(self.save(with_team(team), root=other).get_json()["success"])
        with mock.patch("routes.project_description._projects_root_default", return_value=str(self.base / "none")):
            data = self.client.get("/project_description_suggestions",
                                   query_string={"projectPath": str(self.root)}).get_json()
        self.assertEqual(data["suggestions"]["team_roles"],
                         [{"value": "Test lead", "count": 2}, {"value": "Hot-wire vent operator", "count": 1}])

    def test_metadata_report_csv_lists_the_team_and_days(self):
        plan = {"planName": "Plan", "meta": {}, "experiments": [
            {"id": 1, "name": "R1", "meta": {"plannedDate": "2026-06-29"}},
            {"id": 2, "name": "R2", "meta": {"plannedDate": "2026-06-30"}},
            {"id": 3, "name": "R3", "meta": {"plannedDate": "2026-07-01"}},
        ]}
        (self.root / "Plan" / "Experiment_Plan_v000.json").write_text(json.dumps(plan), encoding="utf-8")
        team = [member("m1", "A. Hansen", organisation="DBI", roles=["Safety officer", "First aider"],
                       days={"2026-06-29": "present", "2026-06-30": "absent"})]
        self.assertTrue(self.save(with_team(team, "30 Jun: covered by M. Larsen.")).get_json()["success"])
        result = self.client.post("/export_metadata_report_artifact",
                                  json={"projectPath": str(self.root), "format": "csv"}).get_json()
        self.assertTrue(result["success"], result)
        with open(result["path"], encoding="utf-8-sig", newline="") as handle:
            rows = list(csv.reader(handle))
        start = rows.index(["[TAB] Project Team"])
        self.assertEqual(rows[start + 1], ["Campaign Dates", "2026-06-29, 2026-06-30, 2026-07-01"])
        self.assertEqual(rows[start + 3], ["1", "A. Hansen", "DBI", "Safety officer, First aider", "1 of 3",
                                           "2026-06-29", "2026-06-30", "2026-07-01", ""])
        self.assertEqual(rows[start + 4], ["Team Notes", "30 Jun: covered by M. Larsen."])
        self.assertIn(["Responsible", project_team.RESPONSIBLE_MISSING], rows)
        self.assertLess(start, rows.index(["[TAB] Plan"]))

    def test_every_export_names_the_team_leads(self):
        (self.root / "Plan" / "Experiment_Plan_v000.json").write_text(
            json.dumps({"planName": "Plan", "meta": {}, "experiments": []}), encoding="utf-8")
        self.assertTrue(self.save(with_team([member(roles=["Project lead"])])).get_json()["success"])
        exports = {
            "/export_metadata_report_artifact": {},
            "/export_plan_artifact": {"planName": "Plan", "experiments": [], "meta": {}},
            "/export_daq_artifact": {"daqSystems": []},
            "/export_sensors_mapping_artifact": {"mappingsByGroup": {}},
            "/export_cameras_mapping_artifact": {"mappingsByGroup": {}},
            "/export_gas_mixing_artifact": {"records": []},
        }
        for route, extra in exports.items():
            result = self.client.post(route, json={"projectPath": str(self.root), "format": "csv", **extra}).get_json()
            self.assertTrue(result and result.get("success"), (route, result))
            with open(result["path"], encoding="utf-8-sig", newline="") as handle:
                rows = list(csv.reader(handle))
            self.assertIn(["Responsible", "A. Hansen (Project lead)"], rows, route)

    def test_metadata_report_pdf_has_a_team_page(self):
        try:
            import fitz  # noqa: F401
        except Exception:
            self.skipTest("PyMuPDF not installed")
        (self.root / "Plan" / "Experiment_Plan_v000.json").write_text(
            json.dumps({"planName": "Plan", "meta": {}, "experiments": []}), encoding="utf-8")
        self.assertTrue(self.save(with_team([member(roles=["First aider"])])).get_json()["success"])
        result = self.client.post("/export_metadata_report_artifact",
                                  json={"projectPath": str(self.root), "format": "pdf"}).get_json()
        self.assertTrue(result["success"], result)
        import fitz
        with fitz.open(result["path"]) as doc:
            text = doc[1].get_text()
        self.assertIn("Project Team", text)
        self.assertIn("A. Hansen", text)
        self.assertIn("First aider", text)


if __name__ == "__main__":
    unittest.main()
