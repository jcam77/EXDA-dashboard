"""Empirical Wavelet Transform analysis pipeline for pressure signals.

Two entry points:
- analyze_ewt_signal: a channel read from the project file at full resolution
  (daq_reader). Above EWT_MAX_SAMPLES the signal is reduced with an
  anti-alias filter (scipy.signal.decimate, FIR, zero phase) and the factor is
  recorded. Finding F4: EWT used to run on the plot preview (min/max envelope
  rows), which are extremes at uneven times, not a sampled signal.
- analyze_ewt_content: text content sent by the browser (files not in the
  project).
"""

import math

import numpy as np
from scipy import signal
from modules import pressure_analysis, signal_reduction
from modules.data_parser import normalize_pressure_to_kpa, parse_time_signal_content

# EWT runs twice per analysis (modes, cutoff estimate); 200 000 samples take a
# few seconds. Longer signals are decimated (filtered) to at most this length.
EWT_MAX_SAMPLES = 200_000
MAX_DECIMATION_STAGE = 10


class EwtInputError(ValueError):
    pass

try:
    import ewtpy
    HAS_EWT = True
except Exception:
    HAS_EWT = False

try:
    import pywt
    HAS_PYWT = True
except Exception:
    HAS_PYWT = False


def parse_data_content(content, channel_index=0):
    """Parse time/signal columns from raw text content."""
    return parse_time_signal_content(content, channel_index=channel_index)


def resample_uniform(t, y):
    """Resample irregular samples onto a uniform time basis."""
    t = np.asarray(t)
    y = np.asarray(y)
    if t.size < 2:
        return t, y, 1.0
    dt_raw = np.diff(t)
    dt_raw = dt_raw[dt_raw > 0]
    if dt_raw.size == 0:
        return t, y, 1.0
    dt_ref = np.median(dt_raw)
    fs_ref = 1.0 / dt_ref
    duration = t[-1] - t[0]
    n = int(np.round(duration * fs_ref)) + 1
    t_uni = np.linspace(t[0], t[-1], n)
    y_uni = np.interp(t_uni, t, y)
    return t_uni, y_uni, fs_ref


def perform_dwt_analysis(y, level=4):
    """Compute SWT/DWT modes as a fallback spectral decomposition."""
    if not HAS_PYWT:
        return np.array([y])
    if level <= 0:
        return np.array([y])

    original_len = len(y)
    # SWT needs length to be a multiple of 2**level. Pad if needed.
    use_level = int(level)
    min_len = 2 ** use_level
    if original_len < min_len:
        use_level = int(np.floor(np.log2(max(original_len, 1))))
        if use_level <= 0:
            return np.array([y])

    block = 2 ** use_level
    target_len = int(np.ceil(original_len / block) * block)
    if target_len != original_len:
        y = np.pad(y, (0, target_len - original_len), mode='edge')

    coeffs = pywt.swt(y, "db4", level=use_level)
    modes = [coeffs[-1][0]] + [c[1] for c in reversed(coeffs)]
    modes_arr = np.array(modes)
    if modes_arr.shape[1] > original_len:
        modes_arr = modes_arr[:, :original_len]
    return modes_arr


def perform_ewt_analysis(y, fs, max_num_peaks=5):
    """Run EWT decomposition and return modes or an error message."""
    if not HAS_EWT:
        return None, "EWT library unavailable"
    try:
        ewt, _, _ = ewtpy.EWT1D(y, N=max_num_peaks)
        return ewt.T, None
    except Exception as e:
        return None, f"EWT failed ({e})"


def calculate_energy(modes):
    """Compute absolute and relative mode energies."""
    energies = [float(np.sum(m ** 2)) for m in modes]
    total = sum(energies) if sum(energies) > 0 else 1.0
    pcts = [float((e / total) * 100.0) for e in energies]
    return energies, pcts


def downsample_plot_data(t, raw, modes, max_points=2000):
    """Raw signal and modes for plotting: a min/max envelope over all series,
    so peaks stay visible (display only; at most about twice max_points rows)."""
    if len(t) == 0:
        return []
    safe_max_points = int(max_points) if max_points and int(max_points) > 0 else 2000
    series = np.column_stack([np.asarray(raw, dtype=float)] + [np.asarray(m, dtype=float) for m in modes])
    plot = []
    for i in signal_reduction.envelope_row_indices(series, safe_max_points):
        row = {"time": float(t[i]), "raw": float(raw[i])}
        for m_idx, m in enumerate(modes):
            row[f"mode_{m_idx}"] = float(m[i])
        plot.append(row)
    return plot


def decimation_stages(n_samples, max_samples=EWT_MAX_SAMPLES):
    """Integer factors (each <= MAX_DECIMATION_STAGE) whose product brings
    n_samples to at most max_samples; [] when no reduction is needed."""
    stages = []
    remaining = n_samples
    while remaining > max_samples:
        needed = math.ceil(remaining / max_samples)
        factor = min(MAX_DECIMATION_STAGE, max(2, needed))
        stages.append(factor)
        remaining = math.ceil(remaining / factor)
    return stages


def decimate_for_ewt(y, fs, max_samples=EWT_MAX_SAMPLES):
    """(y, fs, info): anti-alias filtered decimation (FIR, zero phase) in stages."""
    y = np.asarray(y, dtype=float)
    stages = decimation_stages(y.size, max_samples)
    info = {
        "samplesOriginal": int(y.size),
        "fsOriginalHz": float(fs),
        "decimationFactor": 1,
        "decimationStages": [],
        "antiAliasFilter": None,
    }
    for factor in stages:
        y = signal.decimate(y, factor, ftype="fir", zero_phase=True)
    factor_total = int(np.prod(stages)) if stages else 1
    fs_used = float(fs) / factor_total
    if stages:
        info.update({
            "decimationFactor": factor_total,
            "decimationStages": [int(f) for f in stages],
            "antiAliasFilter": (f"scipy.signal.decimate, FIR, zero phase, stages {' x '.join(map(str, stages))}; "
                                f"content above {fs_used / 2:g} Hz removed"),
        })
    info.update({"samplesUsed": int(y.size), "fsUsedHz": fs_used})
    return y, fs_used, info


def _resolve_knee_modes(max_num_peaks, knee_modes=None):
    """Resolve internal mode count used for knee estimation."""
    if knee_modes is None:
        return max(2, min(10, max(int(max_num_peaks), 8)))
    try:
        candidate = int(knee_modes)
    except (TypeError, ValueError):
        return max(2, min(10, max(int(max_num_peaks), 8)))
    return max(2, min(10, max(int(max_num_peaks), candidate)))


def analyze_ewt_content(
    content,
    max_num_peaks=5,
    num_modes=None,
    max_points=2000,
    knee_modes=None,
    channel_index=0,
    input_unit="auto",
    convert_to_kpa=True,
):
    """Run full EWT workflow and return summary, modes, and recommendations."""
    # Backward compatibility: accept legacy num_modes if provided by older callers.
    if num_modes is not None:
        max_num_peaks = num_modes
    max_num_peaks = max(1, min(10, int(max_num_peaks)))

    t, y, err = parse_data_content(content, channel_index=channel_index)
    if err:
        return {"error": err}
    y, unit_note, pressure_unit = normalize_pressure_to_kpa(
        y,
        content=content,
        input_unit=input_unit,
        convert_to_kpa=bool(convert_to_kpa),
    )

    t_uni, y_uni, fs = resample_uniform(t, y)
    return _ewt_core(t_uni, y_uni, fs, max_num_peaks=max_num_peaks, max_points=max_points,
                     knee_modes=knee_modes, pressure_unit=pressure_unit, unit_note=unit_note)


def analyze_ewt_signal(
    t,
    y,
    *,
    file_unit="",
    input_unit="auto",
    convert_to_kpa=True,
    window_start=None,
    window_end=None,
    max_num_peaks=5,
    max_points=2000,
    knee_modes=None,
    max_samples=EWT_MAX_SAMPLES,
    source=None,
):
    """EWT on a channel read at full resolution (F4). Raises EwtInputError.

    Order: finite samples -> time window -> unit (file header wins, F5) ->
    uniform time axis (text files only) -> filtered decimation if needed -> EWT.
    """
    max_num_peaks = max(1, min(10, int(max_num_peaks)))
    t = np.asarray(t, dtype=float)
    y = np.asarray(y, dtype=float)
    finite = np.isfinite(t) & np.isfinite(y)
    dropped = int(t.size - np.count_nonzero(finite))
    t, y = t[finite], y[finite]
    if t.size < 16:
        raise EwtInputError("Too few samples for EWT (need at least 16).")
    order = np.argsort(t, kind="stable")
    t, y = t[order], y[order]
    try:
        t, y, window = pressure_analysis._crop(t, y, window_start, window_end)
        unit_token, unit_origin = pressure_analysis._resolve_unit(file_unit, input_unit)
    except pressure_analysis.PressureAnalysisError as exc:
        raise EwtInputError(str(exc)) from exc
    if t.size < 16:
        raise EwtInputError("Too few samples in the time window for EWT (need at least 16).")
    y, output_unit, unit_note = pressure_analysis._convert_units(y, unit_token, bool(convert_to_kpa))

    notes = []
    if dropped:
        notes.append(f"{dropped} non-finite samples ignored.")
    dt_ref, uniform = pressure_analysis._sample_interval_info(t)
    if uniform and dt_ref:
        fs = 1.0 / dt_ref
    else:
        t, y, fs = resample_uniform(t, y)
        notes.append("Time axis was not uniform: resampled to its median step before EWT.")
    reader_fs = (source or {}).get("fsHz")
    if reader_fs and np.isfinite(reader_fs) and reader_fs > 0 and uniform:
        fs = float(reader_fs)  # the rate stated in the file (TPC5/MF4)

    y_used, fs_used, decimation = decimate_for_ewt(y, fs, max_samples=max_samples)
    t_used = t[0] + np.arange(y_used.size) / fs_used
    if decimation["decimationFactor"] > 1:
        notes.append(
            f"Decimated by {decimation['decimationFactor']} with an anti-alias filter "
            f"({decimation['samplesOriginal']:,} -> {decimation['samplesUsed']:,} samples, "
            f"{decimation['fsOriginalHz']:g} -> {fs_used:g} Hz); EWT sees content up to {fs_used / 2:g} Hz."
        )

    result = _ewt_core(t_used, y_used, fs_used, max_num_peaks=max_num_peaks, max_points=max_points,
                       knee_modes=knee_modes, pressure_unit=output_unit, unit_note=unit_note)
    if "error" in result:
        raise EwtInputError(result["error"])
    result["summary"].update({
        "fsOriginal": decimation["fsOriginalHz"],
        "samplesOriginal": decimation["samplesOriginal"],
        "decimationFactor": decimation["decimationFactor"],
        "unitOrigin": unit_origin,
    })
    result["processing"] = {
        "source": source or {},
        "window": window,
        "unit": {"input": unit_token or None, "origin": unit_origin, "output": output_unit, "note": unit_note},
        "decimation": decimation,
        "notes": notes,
        "dataPath": "full-resolution file read (daq_reader), not the plot preview",
    }
    return result


def _ewt_core(t_uni, y_uni, fs, *, max_num_peaks, max_points, knee_modes, pressure_unit, unit_note):
    """EWT modes, energies, cumulative energy and cutoff suggestion on a uniform signal."""
    modes, warning = perform_ewt_analysis(y_uni, fs, max_num_peaks=max_num_peaks)
    if modes is None:
        return {"error": warning or "EWT failed"}
    energies, pcts = calculate_energy(modes)
    plot_data = downsample_plot_data(t_uni, y_uni, modes, max_points=max_points)
    energy_table = []
    for i in range(len(energies)):
        mode = modes[i]
        f, pxx = signal.periodogram(mode, fs)
        if len(f) > 1:
            valid = f > 0
            if np.any(valid):
                peak_f = float(f[valid][np.argmax(pxx[valid])])
            else:
                peak_f = float(f[np.argmax(pxx)])
        else:
            peak_f = 0.0
        guess = "Acoustic Oscillations"
        if peak_f < 30:
            guess = "Flame Propagation + Hydrodynamic/Diffusion Instabilities"
        elif peak_f < 100:
            guess = "External Explosion + Helmholtz Oscillations"
        elif peak_f > 350:
            guess = "High Frequency Oscillations"
        energy_table.append({
            "mode": i,
            "energy": energies[i],
            "pct": pcts[i],
            "peakHz": peak_f,
            "guess": guess
        })

    def knee_from_curve(freqs, cum_pct):
        if len(freqs) < 2:
            return None, None, None
        f_norm = (freqs - freqs[0]) / (freqs[-1] - freqs[0]) if freqs[-1] != freqs[0] else np.zeros_like(freqs)
        c_norm = (cum_pct - cum_pct[0]) / (cum_pct[-1] - cum_pct[0]) if cum_pct[-1] != cum_pct[0] else np.zeros_like(cum_pct)
        distances = np.abs(c_norm - f_norm) / np.sqrt(2)
        knee_idx = int(np.argmax(distances))
        return knee_idx, float(freqs[knee_idx]), float(cum_pct[knee_idx])

    suggestion = None
    cumulative = []
    ewt_cumulative = []
    mode_spectrum = []
    knee_modes = _resolve_knee_modes(max_num_peaks=max_num_peaks, knee_modes=knee_modes)

    knee_modes_data, knee_warning = perform_ewt_analysis(y_uni, fs, max_num_peaks=knee_modes)
    knee_energy_table = []
    if knee_modes_data is None:
        # F1: the second pass (more modes, for the cutoff estimate) failed. Keep
        # the first-pass result and estimate the cutoff from its modes, and say so.
        knee_warning = (f"The {knee_modes}-mode EWT pass for the cutoff estimate failed "
                        f"({knee_warning or 'no result'}); the cutoff is estimated from the "
                        f"{int(modes.shape[0])} modes shown.")
        knee_modes = int(modes.shape[0])
        knee_energy_table = [{"mode": row["mode"], "pct": row["pct"], "peakHz": row["peakHz"]} for row in energy_table]
    else:
        knee_energies, knee_pcts = calculate_energy(knee_modes_data)
        for i in range(len(knee_energies)):
            mode = knee_modes_data[i]
            f, pxx = signal.periodogram(mode, fs)
            if len(f) > 1:
                valid = f > 0
                if np.any(valid):
                    peak_f = float(f[valid][np.argmax(pxx[valid])])
                else:
                    peak_f = float(f[np.argmax(pxx)])
            else:
                peak_f = 0.0
            knee_energy_table.append({
                "mode": i,
                "pct": knee_pcts[i],
                "peakHz": peak_f
            })

    mode_spectrum = [
        {
            "mode": row["mode"],
            "freq": float(row["peakHz"]),
            "energyPct": float(row["pct"])
        }
        for row in knee_energy_table
        if row["peakHz"] and row["peakHz"] > 0
    ]

    if knee_warning and warning:
        warning = f"{warning}; {knee_warning}"
    elif knee_warning and not warning:
        warning = knee_warning

    freq_energy = [
        (row["peakHz"], row["pct"])
        for row in knee_energy_table
        if row["peakHz"] and row["peakHz"] > 0
    ]
    if len(freq_energy) >= 2:
        freq_energy.sort(key=lambda x: x[0])
        freqs = np.array([x[0] for x in freq_energy], dtype=float)
        cum = np.cumsum([x[1] for x in freq_energy])
        total = cum[-1] if cum[-1] > 0 else 1.0
        cum_pct = (cum / total) * 100.0

        ewt_cumulative = [
            {"freq": float(freqs[i]), "energyPct": float(cum_pct[i])}
            for i in range(len(freqs))
        ]
        cumulative = ewt_cumulative

        target_pct = 95.0
        idx_target = int(np.argmax(cum_pct >= target_pct)) if np.any(cum_pct >= target_pct) else len(cum_pct) - 1
        cutoff_target = float(freqs[idx_target])
        suggestion = {
            "cutoffHz": float(np.round(cutoff_target, 1)),
            "basis": "Energy-retention target",
            "note": f"Cutoff chosen as the lowest mode-peak frequency where cumulative energy reaches {target_pct:.0f}% (estimated using {knee_modes} EWT MRA components)."
        }
    if suggestion is None:
        warning = warning or "Insufficient EWT mode peaks to estimate cutoff; try increasing modes or checking input data."

    return {
        "summary": {
            "samples": int(len(t_uni)),
            "fs": float(fs),
            "maxNumPeaks": int(modes.shape[0]),
            "numModes": int(modes.shape[0]),
            "usesEWT": bool(HAS_EWT),
            "usesPyWT": bool(HAS_PYWT),
            "kneeModesUsed": int(knee_modes),
            "pressureUnit": pressure_unit,
            "unitNote": unit_note,
            "suggestedFilter": suggestion
        },
        "energy": energy_table,
        "modeSpectrum": mode_spectrum,
        "ewtCumulative": ewt_cumulative,
        "cumulative": cumulative,
        "plot_data": plot_data,
        "warning": warning
    }
