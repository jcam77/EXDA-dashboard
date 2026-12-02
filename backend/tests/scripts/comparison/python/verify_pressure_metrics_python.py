"""Export Python pressure metrics for comparison against Octave results."""

from __future__ import annotations

import csv
from pathlib import Path
import sys



REPO_ROOT = Path(__file__).resolve().parents[5]
BACKEND_ROOT = REPO_ROOT / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from modules import daq_reader, pressure_analysis  # noqa: E402

REFERENCE_DATA_DIR = REPO_ROOT / "backend" / "tests" / "reference_data"
RESULTS_DIR = REPO_ROOT / "backend" / "tests" / "results"

INPUTS = {
    "clean_raw": REFERENCE_DATA_DIR / "experimental_data_001_clean.csv",
    "noisy_raw": REFERENCE_DATA_DIR / "experimental_data_001_noisy.csv",
    "noisy_filtered": REFERENCE_DATA_DIR / "experimental_data_001_noisy.csv",
}
OUTPUT_CSV = RESULTS_DIR / "pressure_metrics_python.csv"


# The fixtures are gauge pressure in kPa (stated, not guessed from magnitude).
INPUT_UNIT = "kPa"
CUTOFF_HZ = 20.0
ORDER = 4
END_FRACTION = 0.05  # end threshold 5 % of Pmax (decay 95 %)


def metric_row(path: Path, use_raw: bool) -> dict[str, float | str]:
    """Metrics exactly as EXDA computes them for a project file: daq_reader reads the
    file, analyze_pressure_signal processes it (full precision)."""
    t, y, _source = daq_reader.read_channel(str(path), 0)
    result = pressure_analysis.analyze_pressure_signal(
        t, y, file_unit=INPUT_UNIT, input_unit="auto", convert_to_kpa=True,
        use_raw=use_raw, cutoff=CUTOFF_HZ, order=ORDER, impulse_drop=END_FRACTION,
    )
    values = result["processing"]["metricValues"]
    status = str(result["metrics"]["status"]).split(". ")[0]
    return {"pMax": values["pMax"], "tMax": values["tMax"], "impulse": values["impulse"], "status": status}


def main() -> int:
    for label, path in INPUTS.items():
        if not path.exists():
            raise FileNotFoundError(f"Missing input for {label}: {path}")

    rows: list[list[str]] = []
    for series, path in INPUTS.items():
        metrics = metric_row(path, use_raw=(series != "noisy_filtered"))
        rows.append(
            [
                series,
                f"{float(metrics['pMax']):.5f}",
                f"{float(metrics['tMax']):.5f}",
                f"{float(metrics['impulse']):.5f}",
                str(metrics["status"]),
            ]
        )

    OUTPUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_CSV.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["series", "pMax", "tMax", "impulse", "status"])
        writer.writerows(rows)

    print(f"Wrote Python pressure metrics: {OUTPUT_CSV}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
