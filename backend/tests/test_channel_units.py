"""F10: unit hints from channel names match whole words, not substrings."""

import sys
import unittest
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from modules.channel_units import name_words, unit_hint_from_name  # noqa: E402


class ChannelNameHintTests(unittest.TestCase):
    def test_trigger_words(self):
        for label, word in (("5280A_TriggerIn", "trigger"), ("IGN_1", "ign"), ("Ignition", "ignition"),
                            ("TrigOut", "trig"), ("TTL", "ttl"), ("Voltage", "voltage"), ("volt 2", "volt")):
            self.assertEqual(unit_hint_from_name(label), ("V", "trigger", word), label)

    def test_concentration_words(self):
        for label, word in (("H2conc", "conc"), ("h2_conc", "conc"), ("H2CM", "h2cm"), ("Hydrogen", "hydrogen"),
                            ("ppm", "ppm"), ("Concentration 1", "concentration")):
            self.assertEqual(unit_hint_from_name(label), ("ppm", "concentration", word), label)

    def test_words_inside_other_words_do_not_count(self):
        # "signal" contains "ign", "revolt" contains "volt", "concrete" contains "conc".
        for label in ("Signal", "signal_1", "Revolt", "concrete_wall", "Design", "P3_7061B", "Serial_No", "Y[4]"):
            self.assertIsNone(unit_hint_from_name(label), label)

    def test_name_words(self):
        self.assertEqual(name_words("5280A_TriggerIn"), ["5280a", "5280", "a", "triggerin", "trigger", "in"])
        self.assertEqual(name_words(""), [])


if __name__ == "__main__":
    unittest.main()
