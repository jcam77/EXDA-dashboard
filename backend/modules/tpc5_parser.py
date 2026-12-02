"""TPC5 helpers that convert binary data into numeric text tables."""

from __future__ import annotations

import numpy as np

from modules import signal_reduction

try:
    import h5py
except Exception:  # pragma: no cover - optional dependency
    h5py = None


def _decode_text(value):
    if isinstance(value, bytes):
        try:
            return value.decode("utf-8", errors="ignore")
        except Exception:
            return str(value)
    return str(value)



class Tpc5AttributeError(ValueError):
    """A channel lacks a timing or scaling attribute; nothing is assumed."""


# Attributes that set the time axis (block) and the scaling (channel). EXDA
# never assumes them (no 1 Hz, no factor 1, no offset 0): a file without them
# is refused with a message naming what is missing (finding F18).
REQUIRED_BLOCK_ATTRS = ("sampleRateHertz", "triggerSample", "triggerTimeSeconds")
REQUIRED_CHANNEL_ATTRS = ("binToVoltFactor", "binToVoltConstant", "voltToPhysicalFactor", "voltToPhysicalConstant")
_NONZERO = {"sampleRateHertz", "binToVoltFactor", "voltToPhysicalFactor"}


def _required_float(attrs, key):
    """The attribute as a finite float, or None when missing or not a number."""
    if key not in attrs:
        return None
    value = attrs.get(key)
    if isinstance(value, np.ndarray):
        if value.size == 0:
            return None
        value = value.reshape(-1)[0]
    try:
        number = float(value)
    except Exception:
        return None
    return number if np.isfinite(number) else None


def timing_and_scaling(channel, block, label):
    """Timing and scaling of one channel, read from the file only.

    Returns {sample_rate, trigger_sample, trigger_time, bin_to_volt_factor,
    bin_to_volt_constant, volt_to_phys_factor, volt_to_phys_constant}.
    Raises Tpc5AttributeError when one is missing or invalid (the sample rate
    and both factors must also be non-zero, the sample rate positive).
    """
    found, problems = {}, []
    for attrs, keys in ((block.attrs, REQUIRED_BLOCK_ATTRS), (channel.attrs, REQUIRED_CHANNEL_ATTRS)):
        for key in keys:
            value = _required_float(attrs, key)
            if value is None:
                problems.append(f"{key} (missing)" if key not in attrs else f"{key} (not a number)")
            elif key in _NONZERO and (value == 0 or (key == "sampleRateHertz" and value < 0)):
                problems.append(f"{key} (= {value:g})")
            else:
                found[key] = value
    if problems:
        raise Tpc5AttributeError(
            f'TPC5 channel "{label}" has no valid {", ".join(problems)}. These set the time axis and the '
            "scaling of the data, and EXDA does not assume them, so the file is not read. "
            "Export the file again from the DAQ software."
        )
    return {
        "sample_rate": found["sampleRateHertz"],
        "trigger_sample": int(round(found["triggerSample"])),
        "trigger_time": found["triggerTimeSeconds"],
        "bin_to_volt_factor": found["binToVoltFactor"],
        "bin_to_volt_constant": found["binToVoltConstant"],
        "volt_to_phys_factor": found["voltToPhysicalFactor"],
        "volt_to_phys_constant": found["voltToPhysicalConstant"],
    }


def _collect_channels(handle):
    channels = []
    measurements = handle.get("measurements")
    if measurements is None:
        return channels

    for measurement_key in measurements.keys():
        channels_group = measurements.get(f"{measurement_key}/channels")
        if channels_group is None:
            continue
        for channel_key in channels_group.keys():
            channel = channels_group[channel_key]
            blocks = channel.get("blocks")
            if blocks is None:
                continue
            block_keys = list(blocks.keys())
            if not block_keys:
                continue
            block = blocks[block_keys[0]]
            raw_dataset = block.get("raw")
            if raw_dataset is None:
                continue
            raw = raw_dataset[()]
            if raw is None:
                continue
            raw = np.asarray(raw).reshape(-1)
            if raw.size == 0:
                continue

            name = _decode_text(channel.attrs.get("name", f"channel_{channel_key}")).strip()
            if not name:
                name = f"channel_{channel_key}"
            unit = _decode_text(channel.attrs.get("physicalUnit", "")).strip()

            scale = timing_and_scaling(channel, block, name)
            sample_rate = scale["sample_rate"]
            trigger_sample = scale["trigger_sample"]
            trigger_time = scale["trigger_time"]

            values = raw.astype(float)
            volts = values * scale["bin_to_volt_factor"] + scale["bin_to_volt_constant"]
            physical = volts * scale["volt_to_phys_factor"] + scale["volt_to_phys_constant"]

            channels.append(
                {
                    "name": f"{name} [{unit}]" if unit else name,
                    "sample_rate": sample_rate,
                    "trigger_sample": trigger_sample,
                    "trigger_time": trigger_time,
                    "values": physical,
                }
            )
    return channels


def tpc5_to_content(
    file_path: str,
    max_channels: int = 64,
    max_samples: int = 200000,
    time_start: float | None = None,
    time_end: float | None = None,
    info: dict | None = None,
):
    """Return TPC5 as CSV-like text content compatible with existing parsers.

    Above max_samples the rows are reduced with a min/max envelope (peaks and
    clipping stay visible). If `info` is given it receives the real sample
    count and sampling rate (see signal_reduction.reduction_info).
    """
    if h5py is None:
        return None, (
            "TPC5 support requires optional dependency 'h5py'. "
            "Install with: pip install h5py"
        )

    try:
        with h5py.File(file_path, "r") as handle:
            channels = _collect_channels(handle)
    except Tpc5AttributeError as exc:
        return None, str(exc)
    except Exception as exc:
        return None, f"Failed to read TPC5 file: {exc}"

    if not channels:
        return None, "TPC5 file has no readable numeric channels."

    if max_channels > 0 and len(channels) > max_channels:
        channels = channels[:max_channels]

    # One time axis for all channels: they must share the sampling and trigger.
    timing = {(ch["sample_rate"], ch["trigger_sample"], ch["trigger_time"]) for ch in channels}
    if len(timing) > 1:
        rates = ", ".join(f'{ch["name"]}: {ch["sample_rate"]:g} Hz' for ch in channels)
        return None, (
            "The channels of this TPC5 file have different sample rates or trigger positions, so they cannot "
            f"be shown on one time axis ({rates}). Open the channels one at a time in the screening peak table."
        )

    lengths = [len(ch["values"]) for ch in channels if len(ch["values"]) > 0]
    if not lengths:
        return None, "TPC5 file has no non-empty channels."
    min_len = min(lengths)
    channels = [{**ch, "values": ch["values"][:min_len]} for ch in channels]

    ref = channels[0]
    sample_idx = np.arange(min_len, dtype=np.int64)
    t_all = (
        sample_idx.astype(float) - float(ref["trigger_sample"])
    ) / float(ref["sample_rate"]) + float(ref["trigger_time"])

    start = float(time_start) if time_start is not None and np.isfinite(time_start) else None
    end = float(time_end) if time_end is not None and np.isfinite(time_end) else None
    if start is not None and end is not None and start > end:
        start, end = end, start

    if start is not None or end is not None:
        window_mask = np.ones_like(t_all, dtype=bool)
        if start is not None:
            window_mask &= t_all >= start
        if end is not None:
            window_mask &= t_all <= end
        sample_idx = sample_idx[window_mask]
        if sample_idx.size == 0:
            return None, "TPC5 time window has no samples."

    total_in_window = int(sample_idx.size)
    reduced = max_samples > 0 and sample_idx.size > max_samples
    if reduced:
        window_values = np.column_stack([ch["values"][sample_idx] for ch in channels])
        sample_idx = sample_idx[signal_reduction.envelope_row_indices(window_values, max_samples)]
        del window_values

    t = (
        sample_idx.astype(float) - float(ref["trigger_sample"])
    ) / float(ref["sample_rate"]) + float(ref["trigger_time"])
    channels = [{**ch, "values": ch["values"][sample_idx]} for ch in channels]

    finite_mask = np.isfinite(t)
    for ch in channels:
        finite_mask &= np.isfinite(ch["values"])
    if not np.any(finite_mask):
        return None, "TPC5 file has no finite numeric rows."

    t = t[finite_mask]
    matrix = np.column_stack([ch["values"][finite_mask] for ch in channels])

    if info is not None:
        info.update(signal_reduction.reduction_info(total_in_window, len(t), ref["sample_rate"], reduced))

    header = ["time"] + [ch["name"] for ch in channels]
    lines = [",".join(header)]
    for row_idx in range(len(t)):
        row_values = ",".join(f"{float(v):.12g}" for v in matrix[row_idx])
        lines.append(f"{float(t[row_idx]):.12g},{row_values}")

    return "\n".join(lines), None
