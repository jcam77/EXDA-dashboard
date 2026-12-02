"""Unit hints from a channel name, for channels whose file gives no unit (F10).

Only used when the file states no unit. The name is compared word by word, not
as a substring, so "signal" no longer counts as "ign" (ignition) and "Revolt"
not as "volt". Words are split on separators, case changes and digits:

    "5280A_TriggerIn" -> 5280a, triggerin, 5280, a, trigger, in
    "H2conc"          -> h2conc, h, 2, conc
    "IGN_1"           -> ign, 1

A hint is always marked as assumed in the screening page (F19).
"""

from __future__ import annotations

import re

TRIGGER_WORDS = ("trigger", "trig", "ign", "ignition", "ttl", "volt", "voltage")
CONCENTRATION_WORDS = ("conc", "concentration", "ppm", "h2cm", "hydrogen")

_PARTS = re.compile(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+")


def name_words(label):
    """Lower-case words of a channel name (whole chunks and their parts), in order, without repeats."""
    text = str(label or "")
    words = []
    for chunk in re.split(r"[^A-Za-z0-9]+", text):
        if not chunk:
            continue
        for word in [chunk, *_PARTS.findall(chunk)]:
            word = word.lower()
            if word not in words:
                words.append(word)
    return words


def unit_hint_from_name(label):
    """(unit, role, matched word) from the channel name, or None.

    Trigger words give V / trigger, concentration words give ppm / concentration.
    """
    words = name_words(label)
    for word in words:
        if word in TRIGGER_WORDS:
            return "V", "trigger", word
    for word in words:
        if word in CONCENTRATION_WORDS:
            return "ppm", "concentration", word
    return None
