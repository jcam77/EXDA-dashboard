"""F4/F5: EWT reads the file at full resolution, decimates with an anti-alias
filter when needed, and uses the file's unit. Temporary folders only."""

import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import app as flask_app  # noqa: E402
from modules import ewt_analysis, project_manager, tpc5_parser  # noqa: E402


class DecimationTests(unittest.TestCase):
    def test_stages(self):
        self.assertEqual(ewt_analysis.decimation_stages(150_000), [])
        self.assertEqual(ewt_analysis.decimation_stages(618_800), [4])           # DAQ-2/3: 200 kHz -> 50 kHz
        self.assertEqual(ewt_analysis.decimation_stages(2_097_152), [10, 2])     # DAQ-1: 1 MHz -> 50 kHz
        for n in (200_001, 999_999, 5_000_000):
            stages = ewt_analysis.decimation_stages(n)
            self.assertTrue(all(2 <= f <= ewt_analysis.MAX_DECIMATION_STAGE for f in stages))
            self.assertLessEqual(-(-n // int(np.prod(stages))), ewt_analysis.EWT_MAX_SAMPLES)

    def test_filtered_decimation_keeps_low_frequencies_and_removes_high_ones(self):
        fs = 100_000.0
        t = np.arange(1_000_000) / fs
        low = np.sin(2 * np.pi * 20.0 * t)
        high = 0.5 * np.cos(2 * np.pi * 40_000.0 * t)  # above the new Nyquist (10 kHz after x5)
        y, fs_used, info = ewt_analysis.decimate_for_ewt(low + high, fs)
        self.assertEqual(info["decimationFactor"], 5)
        self.assertEqual(fs_used, 20_000.0)
        self.assertEqual(info["samplesUsed"], 200_000)
        expected = low[::5]
        core = slice(1000, -1000)  # away from the ends
        # The 40 kHz part is filtered out, not folded onto 0 Hz (plain picking
        # of every 5th sample would add a constant 0.5 here).
        self.assertLess(np.max(np.abs(y[core] - expected[core])), 0.01)
        self.assertGreater(np.max(np.abs((low + high)[::5][core] - expected[core])), 0.4)

    def test_short_signal_is_not_decimated(self):
        y, fs_used, info = ewt_analysis.decimate_for_ewt(np.zeros(1000), 500.0)
        self.assertEqual((info["decimationFactor"], fs_used, y.size), (1, 500.0, 1000))


@unittest.skipIf(tpc5_parser.h5py is None or not ewt_analysis.HAS_EWT, "h5py or ewtpy not installed")
class EwtFileRouteTests(unittest.TestCase):
    def setUp(self):
        self.parent = Path(tempfile.mkdtemp(prefix="exda_ewt_file_"))
        ok, _msg, root = project_manager.create_project_structure(str(self.parent), "EWT-Project")
        self.assertTrue(ok)
        self.root = Path(root)
        fs = 50_000.0
        n = 250_000
        t = np.arange(n) / fs
        pressure_pa = 2000.0 * np.sin(2 * np.pi * 20.0 * t) + 400.0 * np.sin(2 * np.pi * 300.0 * t)
        path = self.root / "Raw_Data" / "R-01" / "DAQ-1" / "run.tpc5"
        path.parent.mkdir(parents=True)
        with tpc5_parser.h5py.File(path, "w") as handle:
            channel = handle.create_group("measurements/00000001/channels/00000001")
            for key, value in {"name": "P1", "physicalUnit": "Pa", "binToVoltFactor": 1.0, "binToVoltConstant": 0.0,
                               "voltToPhysicalFactor": 1.0, "voltToPhysicalConstant": 0.0}.items():
                channel.attrs[key] = value
            block = channel.create_group("blocks/00000001")
            block.attrs["sampleRateHertz"] = fs
            block.attrs["triggerSample"] = 0
            block.attrs["triggerTimeSeconds"] = 0.0
            block.create_dataset("raw", data=pressure_pa.astype(np.float64))
        self.rel = "Raw_Data/R-01/DAQ-1/run.tpc5"

    def tearDown(self):
        shutil.rmtree(self.parent, ignore_errors=True)

    def test_full_resolution_with_file_unit(self):
        response = flask_app.test_client().post("/analyze_ewt_file", json={
            "projectPath": str(self.root), "path": self.rel, "channelIndex": 0,
            "maxNumPeaks": 5, "maxPoints": 1000, "pressureUnit": "auto", "convertToKpa": True,
        })
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        data = response.get_json()
        summary = data["summary"]
        self.assertEqual(summary["samplesOriginal"], 250_000)
        self.assertEqual(summary["fsOriginal"], 50_000.0)
        self.assertEqual(summary["decimationFactor"], 2)
        self.assertEqual(summary["fs"], 25_000.0)
        # F5: the unit comes from the file (Pa), converted to kPa; never an assumed bar.
        self.assertEqual((summary["pressureUnit"], summary["unitOrigin"]), ("kPa", "file header"))
        self.assertAlmostEqual(max(row["raw"] for row in data["plot_data"]), 2.4, delta=0.05)
        self.assertIn("full-resolution", data["processing"]["dataPath"])
        peaks = [row["peakHz"] for row in data["energy"]]
        self.assertTrue(any(abs(p - 20.0) < 2.0 for p in peaks), peaks)

    def test_time_window_and_errors(self):
        client = flask_app.test_client()
        windowed = client.post("/analyze_ewt_file", json={
            "projectPath": str(self.root), "path": self.rel, "windowStart": 1.0, "windowEnd": 3.0,
        }).get_json()
        self.assertEqual(windowed["summary"]["samplesOriginal"], 100_001)
        self.assertEqual(windowed["summary"]["decimationFactor"], 1)
        conflict = client.post("/analyze_ewt_file", json={
            "projectPath": str(self.root), "path": self.rel, "pressureUnit": "bar",
        })
        self.assertEqual(conflict.status_code, 400)
        self.assertIn("conflicts with the unit in the file", conflict.get_json()["error"])
        outside = client.post("/analyze_ewt_file", json={"projectPath": str(self.root), "path": "/etc/hostname"})
        self.assertEqual(outside.status_code, 403)


@unittest.skipIf(not ewt_analysis.HAS_EWT, "ewtpy not installed")
class SecondPassFailureTests(unittest.TestCase):
    """F1: a failing second EWT pass (cutoff estimate) gives a warning, not a crash."""

    def test_first_pass_result_is_kept_with_a_warning(self):
        fs = 500.0
        t = np.arange(1000) / fs
        y = 2.0 * np.sin(2 * np.pi * 20.0 * t) + 0.8 * np.sin(2 * np.pi * 80.0 * t)
        content = "\n".join(f"{ti:.6f} {yi:.6f}" for ti, yi in zip(t, y))
        real = ewt_analysis.perform_ewt_analysis
        calls = []

        def second_pass_fails(signal_values, sample_rate, max_num_peaks=5):
            calls.append(max_num_peaks)
            if len(calls) == 2:
                return None, "EWT failed (simulated)"
            return real(signal_values, sample_rate, max_num_peaks=max_num_peaks)

        with mock.patch.object(ewt_analysis, "perform_ewt_analysis", side_effect=second_pass_fails):
            response = flask_app.test_client().post("/analyze_ewt", json={
                "content": content, "maxNumPeaks": 5, "pressureUnit": "kPa",
            })
        self.assertEqual(calls, [5, 8])
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        data = response.get_json()
        self.assertGreater(len(data["energy"]), 0)
        self.assertIn("cutoff estimate failed (EWT failed (simulated))", data["warning"])
        self.assertEqual(data["summary"]["kneeModesUsed"], data["summary"]["numModes"])

    def test_both_passes_failing_is_a_clear_error(self):
        with mock.patch.object(ewt_analysis, "perform_ewt_analysis", return_value=(None, "EWT failed (simulated)")):
            response = flask_app.test_client().post("/analyze_ewt", json={
                "content": "0 1\n0.002 2\n0.004 3\n0.006 4", "maxNumPeaks": 5, "pressureUnit": "kPa",
            })
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "EWT failed (simulated)")


if __name__ == "__main__":
    unittest.main()
