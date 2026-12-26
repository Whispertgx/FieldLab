"""Exercise the actual JS → CSV → Python path, including the standalone CLI."""
import csv
import json
import math
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from matplotlib.image import imread

import analysis


ROOT = Path(__file__).resolve().parents[1]


def command(*args, check=True):
    return subprocess.run(args, cwd=ROOT, capture_output=True, text=True,
                          check=check, timeout=90)


class AnalysisTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.work = Path(tmp.name)
        cls.samples = cls.work / "simulation data"
        command("node", "examples.js", cls.samples)
        cls.cavity = cls.samples / "cavity.csv"
        cls.fresnel = cls.samples / "fresnel.csv"

    def test_embedded_dashboard_data_matches_the_default_pipeline(self):
        # Keep the offline demo synchronized with the actual CSV analysis.
        text = (ROOT / "analysis.html").read_text(encoding="utf-8")
        demos, _ = json.JSONDecoder().raw_decode(text.split("const samples = ", 1)[1])
        for path in (self.cavity, self.fresnel):
            actual = analysis.analyze(path)
            demo = demos[actual["kind"]]
            self.assertEqual(len(demo["rows"]), len(actual["rows"]))
            for a, b in zip(demo["rows"], actual["rows"]):
                self.assertEqual(a.keys(), b.keys())
                for key, value in b.items():
                    if isinstance(value, float):
                        self.assertAlmostEqual(a[key], value, delta=2e-6)
                    else:
                        self.assertEqual(a[key], value)

    def test_examples_never_overwrite_an_existing_trace(self):
        folder = self.work / "existing"
        folder.mkdir()
        original = folder / "fresnel.csv"
        original.write_text("keep me", encoding="utf-8")
        result = command("node", "examples.js", folder, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(original.read_text(encoding="utf-8"), "keep me")
        self.assertFalse((folder / "cavity.csv").exists())

    def test_cavity_matches_continuum_and_discrete_dispersion(self):
        rows = analysis.analyze(self.cavity)["rows"]
        self.assertEqual({row["mode"] for row in rows}, {"11", "21", "12", "22"})
        for row in rows:
            m, n = map(int, row["mode"])
            f0 = 299.792458 / 2 * math.hypot(m / 48, n / 32)
            # Independent eigenfrequency of the discrete Yee update at S = 0.68.
            q = math.hypot(math.sin(m * math.pi / 96), math.sin(n * math.pi / 64))
            fd = 299.792458 / (math.pi * 0.68) * math.asin(0.68 * q)
            self.assertAlmostEqual(row["theory_ghz"], f0, places=9)
            self.assertAlmostEqual(row["measured_ghz"], fd, delta=1e-4)
            self.assertAlmostEqual(row["error_percent"],
                                   100 * (row["measured_ghz"] / f0 - 1), places=8)

    def test_frequency_tracks_the_samples(self):
        # An off-bin sinusoid prevents a formula-only implementation passing.
        changed = self.work / "detuned.csv"
        with self.cavity.open(newline="") as source:
            data = list(csv.reader(source))
        for row in data[1:]:
            row[2] = 1.5 + math.sin(2 * math.pi * 5.473 * float(row[1]) + 0.2)
        with changed.open("w", newline="") as output:
            csv.writer(output).writerows(data)
        rows = analysis.analyze(changed)["rows"]
        first = next(r for r in rows if r["mode"] == "11")
        self.assertAlmostEqual(first["measured_ghz"], 5.473, delta=1e-4)

    def test_fresnel_complex_phase_and_power_agree_with_js(self):
        script = """
          const rows = require('./experiments/fresnel').scan()
          console.log(JSON.stringify(rows.map(({incident, reflected, transmitted, ...r}) => r)))
        """
        expected = json.loads(command("node", "-e", script).stdout)
        rows = analysis.analyze(self.fresnel)["rows"]
        self.assertEqual([r["ppw"] for r in rows], [16, 32, 64, 128])
        for actual, target in zip(rows, expected):
            for key in ("r", "ri", "t", "ti", "R", "T", "error", "order"):
                with self.subTest(ppw=actual["ppw"], metric=key):
                    if target[key] is None:
                        self.assertIsNone(actual[key])
                    else:
                        self.assertAlmostEqual(actual[key], target[key], delta=1e-9)
        self.assertLess(abs(rows[-1]["r"] + 1 / 3), 0.00041)
        self.assertLess(abs(rows[-1]["t"] - 2 / 3), 0.00041)
        self.assertAlmostEqual(rows[-1]["order"], 2, delta=0.01)

    def test_matched_medium_has_no_reflection_or_observable_order(self):
        matched = self.work / "matched"
        command("node", "examples.js", matched, "1")
        for row in analysis.analyze(matched / "fresnel.csv")["rows"]:
            self.assertEqual(row["R"], 0)
            self.assertIsNone(row["order"])
            self.assertAlmostEqual(row["T"], 1, delta=1e-5)

    def test_reject_malformed_probe_data(self):
        bad = self.work / "bad.csv"
        for source, column, value in [
            (self.cavity, 0, "1"),            # duplicate step
            (self.cavity, 1, "0.005"),        # incorrect time base
            (self.cavity, 2, "nan"),
            (self.fresnel, 0, "9"),           # mixed materials
            (self.fresnel, 1, "20"),          # unsupported grid
            (self.fresnel, 4, "inf"),
            (self.fresnel, 6, ""),
        ]:
            with self.subTest(source=source.name, column=column):
                with source.open(newline="") as stream:
                    rows = list(csv.reader(stream))
                rows[2][column] = value
                with bad.open("w", newline="") as stream:
                    csv.writer(stream).writerows(rows)
                with self.assertRaises(ValueError):
                    analysis.analyze(bad)

    def test_reject_missing_or_unusable_signal(self):
        bad = self.work / "empty.csv"
        for source, column in [(self.cavity, 2), (self.fresnel, 4)]:
            with source.open(newline="") as stream:
                rows = list(csv.reader(stream))
            for row in rows[1:]:
                row[column] = "0"
            with bad.open("w", newline="") as stream:
                csv.writer(stream).writerows(rows)
            with self.assertRaises(ValueError):
                analysis.analyze(bad)

    def test_export_round_trip(self):
        out = self.work / "reports"
        command(sys.executable, "analysis.py", self.fresnel, self.cavity, "--out", out, "--svg")
        for kind in ("cavity", "fresnel"):
            report = json.loads((out / f"{kind}.json").read_text(encoding="utf-8"))
            self.assertEqual(report["kind"], kind)
            self.assertEqual(len(report["rows"]), 4)
            json.dumps(report, allow_nan=False)
            with (out / f"{kind}.csv").open(newline="", encoding="utf-8-sig") as stream:
                rows = list(csv.DictReader(stream))
            self.assertEqual(len(rows), 4)
            key = "measured_ghz" if kind == "cavity" else "R"
            for row, expected in zip(rows, report["rows"]):
                self.assertAlmostEqual(float(row[key]), expected[key], places=7)
            image = imread(out / f"{kind}.png")
            self.assertGreater(image[:, :, :3].std(), 0.01)
            svg = ET.parse(out / f"{kind}.svg").getroot()
            self.assertEqual(svg.tag, "{http://www.w3.org/2000/svg}svg")

    def test_reports_cannot_overwrite_input(self):
        folder = self.work / "unsafe"
        folder.mkdir()
        waveform = folder / "cavity.csv"
        original = self.cavity.read_bytes()
        waveform.write_bytes(original)
        with self.assertRaises(ValueError):
            analysis.export([waveform], folder)
        self.assertEqual(waveform.read_bytes(), original)

    def test_cli_rejects_duplicate_and_truncated_inputs_before_export(self):
        short = self.work / "partial.csv"
        lines = self.fresnel.read_text(encoding="utf-8").splitlines()
        short.write_text("\n".join(lines[:-1]), encoding="utf-8")
        out = self.work / "invalid"
        for second in (self.cavity, short):
            result = command(sys.executable, "analysis.py", self.cavity, second,
                             "--out", out, check=False)
            self.assertEqual(result.returncode, 2, result.stderr)
            self.assertNotIn("Traceback", result.stderr)
            self.assertFalse(list(out.glob("*")))


if __name__ == "__main__":
    unittest.main()
