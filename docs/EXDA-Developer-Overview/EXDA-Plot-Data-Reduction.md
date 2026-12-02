# How EXDA reduces long recordings for plotting

DAQ files hold up to millions of samples per channel (for example 2,097,152 at
1 MHz). A browser cannot draw that quickly, so EXDA reduces the rows it **draws**.
This document says where that happens, how, and which results never use reduced
data. Audience: developers. State: after release 6.1.0 (December 2026).

## Summary

| What | Data used | Where |
| --- | --- | --- |
| Pressure analysis (pMax, tMax, impulse) | **Every sample**, read from the file | `POST /analyze_pressure_file` → `daq_reader.read_channel` |
| Screening peak table (max, time of max in a range) | **Every sample** of each ticked channel | `POST /channel_peaks` → `daq_reader.read_all_channels` |
| Screening plots (pressure and H2 concentration) | Reduced to the display limit (default 2,000 rows) unless **Full Resolution** is ticked | `/read_project_file` and `/preview_multichannel` |
| EWT analysis (project files) | Every sample, read from the file; above 200,000 samples **decimated with an anti-alias filter** (not the envelope), factor recorded | `POST /analyze_ewt_file` → `daq_reader.read_channel` → `ewt_analysis.decimate_for_ewt` |
| Plot series returned with a pressure analysis | Reduced for display (2,000 bins) | `pressure_analysis.envelope_plot_series` |

The reduction never creates values: it only chooses which existing samples to
draw. No filter and no interpolation are applied.

## The method: min/max per interval

[`signal_reduction.envelope_row_indices`](../../backend/modules/signal_reduction.py)

- The rows are split into equal intervals. In every interval, each channel keeps
  its lowest and its highest sample. The first and last sample are always kept.
- The same row indices are used for all channels of a file (limits apply to rows,
  not to the sum over channels).
- With few channels the result is about the display limit; each extra channel can
  add rows, so a file with many channels returns at most about **twice** the limit.
- Because every interval keeps its extremes, **peaks and clipped plateaus are
  always drawn**, and the plotted maximum equals the file's maximum. (On a real
  1 MHz DAQ-1 file, the old method of keeping every k-th sample showed peaks up to
  46 % too low; the envelope matched exactly.)
- What it does not show: between the kept points the line is straight, so the
  exact waveform shape and fine timing need **Full Resolution** or a narrow time
  window.

The pressure-analysis plot uses the same idea in its own function
(`envelope_plot_series`: 2,000 bins, min and max of each; series up to 4,000
samples are returned whole), and the EWT plot of the signal and its modes uses
`envelope_row_indices` over all series.

## Path of a screening plot

```text
file in Raw_Data/<run>/
  │
  ▼
GET /read_project_file  (fullResolution, maxPoints = display limit, windowStart/End)
  ├─ TPC5 → tpc5_parser.tpc5_to_content   time window, then envelope to maxPoints
  ├─ MF4  → mf4_parser.mf4_to_content     time window, then envelope to maxPoints
  └─ text (csv, txt, dat, asc; H2S logs: one recording)
       ├─ with a time window → window, then envelope to maxPoints
       └─ without a window   → whole file, not reduced here
  │   returns text content + sampleInfo (true sample count, true rate, method)
  ▼
POST /preview_multichannel  (content, maxPoints, fullResolution, sourceInfo)
  │   parses the content; if rows > maxPoints and not Full Resolution:
  │   envelope to maxPoints (this is where whole text files are reduced)
  │   summary: totalSamples and samplingRateHz from sourceInfo when the reader
  │   reduced, otherwise from the parsed rows
  ▼
HighResMultiChannelPlot (uPlot) draws the rows
```

Settings (from `RawDataScreeningCorePage.jsx`):

- **Display limit** (`maxPoints`): default 2,000, allowed 100 to 2,000,000.
- **Full Resolution**: sends `fullResolution=1`; nothing is reduced.
- **Limit Time Window**: the window is cut first, then the window is reduced.
- A request without `maxPoints` is reduced to 200,000 rows; 2,000,000 is a
  hard upper limit.

The tiles above the plot show the true sample count and sampling rate of the
file (from `sampleInfo`), the number of rows drawn and the method, so a reduced
view is always labelled as such.

## Checks on the way

- **TPC5:** a channel without a valid sample rate, scaling or trigger attribute
  is refused, with a message naming it (nothing is assumed). The preview also
  refuses a file whose channels have different sample rates or trigger
  positions, because it draws all channels on one time axis
  (`tpc5_parser.timing_and_scaling`).
- **Units:** a unit not stated in the file is marked in the screening page
  ("unit assumed", "no unit in file").

## Compare mode

- Each file goes through the same path with its own time vector.
- Overlay merges the files by exact time stamps; nothing is interpolated.
- Overlay is switched off (back to separate plots) when the sampling rates of
  the compared files differ by more than 20 %.

## Other plots that still pick evenly spaced points (display only)

These are not used by the screening page and do not change any result, but they
can hide a short peak in the drawing:

- vent-time plot (`pressure_analysis.analyze_vent_content`, every k-th point;
  finding F12),
- overlay of several analysed series (`plot_interpolation`, at most 12,000
  evenly spaced time stamps).

## Import Data inspector

The 50-row table in Import Data shows the file structure only. It does not set
or change the plot reduction.

## Practical rules

1. Judge peak values with the **peak table** (every sample), not by reading the plot.
2. For the exact shape or timing of a transient, use **Full Resolution** or a
   narrow time window.
3. The plot envelope is for drawing only. Where a calculation needs fewer
   samples (EWT), EXDA decimates with an anti-alias filter instead, and says so.

## Code map

| Part | File |
| --- | --- |
| Screening page, settings, compare mode | `frontend/src/pages/RawDataScreeningCorePage.jsx` |
| Plot | `frontend/src/components/HighResMultiChannelPlot.jsx` |
| Peak table | `frontend/src/components/PeakTable.jsx`, `/channel_peaks` in `backend/routes/state.py` |
| Read stage, time window, text reduction | `read_project_file`, `_apply_time_window_to_text_content` in `backend/routes/state.py` |
| Binary readers | `backend/modules/tpc5_parser.py`, `backend/modules/mf4_parser.py` |
| Full-resolution reader | `backend/modules/daq_reader.py` |
| Envelope | `backend/modules/signal_reduction.py` |
| Preview parsing and summary | `preview_multichannel` in `backend/routes/calculation_api_routes.py` |
