"""Exercise the BuildKit summary using synthetic vertex records."""
import io
import json
from pathlib import Path
import runpy
import sys
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/build_timings.py"
START = "2026-11-30T12:00:00.012345678Z"
END = "2026-11-30T12:00:01.512345678Z"


def record(**vertex):
    return json.dumps({"vertexes": [vertex]})


class BuildTimingTests(unittest.TestCase):
    def summary(self, *lines):
        output = io.StringIO()
        with patch.object(sys, "stdin", io.StringIO("\n".join(lines))):
            with patch.object(sys, "stdout", output):
                runpy.run_path(str(SCRIPT), run_name="__main__")
        return output.getvalue()

    def test_cold_and_warm_records_show_execution_and_cache_hits(self):
        name = "[linux/amd64 frontend 4/8] RUN npm ci --ignore-scripts"
        cold = self.summary(
            "Buildx warning",
            record(digest="setup", name=name, started=START),
            record(digest="setup", completed=END),
            record(digest="unrelated", name="[frontend 5/8] COPY src ."),
        )
        warm = self.summary(record(digest="setup", name=name, cached=True))
        self.assertIn("Cache hits: **0/12**", cold)
        self.assertIn("| Frontend dependencies | Executed | 1.50 s |", cold)
        self.assertIn("Cache hits: **1/12**", warm)
        self.assertIn("| Frontend dependencies | Cached | — |", warm)
        self.assertNotIn("Buildx warning", cold)

    def test_contract_failures_missing_steps_and_partial_records(self):
        result = self.summary(
            record(digest="api", name="[test-api 1/1] RUN --network=none python3 tests/api_smoke.py", started=START, completed=END, error="private output"),
            record(digest="zig", name="[build 2/2] RUN zig build -Dcpu=baseline", started=START),
        )
        self.assertIn("| API smoke contract | Failed | 1.50 s |", result)
        self.assertIn("| Zig release compilation | Incomplete | — |", result)
        self.assertIn("| Ownership contract | Not reached | — |", result)
        self.assertNotIn("private output", result)
