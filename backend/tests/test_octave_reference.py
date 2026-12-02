"""EXDA's pressure metrics against the stored Octave reference (an independent
implementation of the same definitions), with stated tolerances.

Reference: backend/tests/results/pressure_metrics_octave.csv, written by
backend/tests/scripts/comparison/octave/verify_pressure_metrics_octave.m
(npm run test:octave) with: end threshold 5 % of Pmax (decay 95 %), Butterworth
20 Hz, order 4, input unit kPa (gauge). Inputs: the fixtures in
backend/tests/reference_data/. EXDA's side is computed the way the app does
for a project file: daq_reader reads the file, analyze_pressure_signal
processes it.
"""

import csv
import sys
import unittest
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from modules import daq_reader, pressure_analysis  # noqa: E402

TESTS_DIR = Path(__file__).resolve().parent
OCTAVE_CSV = TESTS_DIR / "results" / "pressure_metrics_octave.csv"
FIXTURES = {
    "clean_raw": ("experimental_data_001_clean.csv", True),
    "noisy_raw": ("experimental_data_001_noisy.csv", True),
    "noisy_filtered": ("experimental_data_001_noisy.csv", False),
}
# The Octave file stores 5 decimals. Raw metrics involve no filter, so they
# must agree to that rounding. Filtered metrics may differ slightly between
# scipy and Octave filter implementations (developer overview, section 9.2).
RAW_ABS_TOLERANCE = 1e-5
FILTERED_REL_TOLERANCE = 1e-3


def exda_metrics(file_name, use_raw):
    t, y, _source = daq_reader.read_channel(str(TESTS_DIR / "reference_data" / file_name), 0)
    result = pressure_analysis.analyze_pressure_signal(
        t, y, file_unit="kPa", input_unit="auto", convert_to_kpa=True,
        use_raw=use_raw, cutoff=20.0, order=4, impulse_drop=0.05,
    )
    return result["processing"]["metricValues"], result["metrics"]["status"]


class OctaveReferenceTests(unittest.TestCase):
    def setUp(self):
        self.assertTrue(OCTAVE_CSV.exists(), f"reference missing: {OCTAVE_CSV}")
        with OCTAVE_CSV.open(newline="", encoding="utf-8") as handle:
            self.reference = {row["series"]: row for row in csv.DictReader(handle)}
        self.assertEqual(set(self.reference), set(FIXTURES))

    def test_raw_metrics_match_octave(self):
        for series in ("clean_raw", "noisy_raw"):
            values, status = exda_metrics(*FIXTURES[series])
            expected = self.reference[series]
            for key in ("pMax", "tMax", "impulse"):
                with self.subTest(series=series, metric=key):
                    self.assertAlmostEqual(values[key], float(expected[key]), delta=RAW_ABS_TOLERANCE)
            self.assertTrue(status.startswith(expected["status"]), status)

    def test_filtered_metrics_match_octave_within_tolerance(self):
        values, status = exda_metrics(*FIXTURES["noisy_filtered"])
        expected = self.reference["noisy_filtered"]
        for key in ("pMax", "impulse"):
            with self.subTest(metric=key):
                reference = float(expected[key])
                self.assertLessEqual(abs(values[key] - reference) / abs(reference), FILTERED_REL_TOLERANCE,
                                     f"{key}: EXDA {values[key]:.6f}, Octave {reference:.5f}")
        self.assertAlmostEqual(values["tMax"], float(expected["tMax"]), delta=RAW_ABS_TOLERANCE)
        self.assertTrue(status.startswith(expected["status"]), status)

    def test_repeated_time_stamps_keep_the_file_order(self):
        # The fixtures contain repeated time stamps; reading must keep their order
        # (a stable sort), or the impulse depends on how equal times are sorted.
        t, y, _source = daq_reader.read_channel(str(TESTS_DIR / "reference_data" / "experimental_data_001_clean.csv"), 0)
        rows = [line.split(",") for line in (TESTS_DIR / "reference_data" / "experimental_data_001_clean.csv")
                .read_text(encoding="utf-8").split()]
        self.assertEqual([float(r[1]) for r in rows], [float(v) for v in y])


if __name__ == "__main__":
    unittest.main()
