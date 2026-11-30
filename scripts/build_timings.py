"""Summarize BuildKit vertex durations without printing build log contents."""
from datetime import datetime
import json
import re
import sys


STEPS = (
    ("frontend", "npm ci", "Frontend dependencies"),
    ("toolchain", "apt-get update", "Toolchain system dependencies"),
    ("toolchain", "curl", "Zig toolchain download"),
    ("frontend", "npm run build", "Frontend build"),
    ("build", "zig build", "Zig release compilation"),
    ("test-api", "python3", "API smoke contract"),
    ("test-observe", "python3", "Observation contract"),
    ("test-controller-a", "python3", "Controller contract (shard 1)"),
    ("test-controller-b", "python3", "Controller contract (shard 2)"),
    ("test-controller-c", "python3", "Controller contract (shard 3)"),
    ("test-ownership", "python3", "Ownership contract"),
    ("runtime", "apt-get update", "Runtime system dependencies"),
)
RUN_STEP = re.compile(r"^\[(?:linux/\S+ )?(\S+) \d+/\d+\] RUN (?:--network=none )?(.*)$")


def render(lines):
    vertices = {}
    for line in lines:
        if not line.lstrip().startswith("{"):
            continue
        for vertex in json.loads(line).get("vertexes", ()):
            vertices.setdefault(vertex["digest"], {}).update(vertex)

    steps = {}
    for vertex in vertices.values():
        match = RUN_STEP.match(vertex.get("name", ""))
        if match:
            stage, command = match.groups()
            for key_stage, prefix, label in STEPS:
                if stage == key_stage and command.startswith(prefix):
                    steps[label] = vertex
                    break

    rows = []
    for _, _, label in STEPS:
        vertex = steps.get(label, {})
        status, duration = "Not reached", "—"
        if vertex.get("error"):
            status = "Failed"
        elif vertex.get("cached"):
            status = "Cached"
        elif vertex.get("completed"):
            status = "Executed"
        elif vertex.get("started"):
            status = "Incomplete"
        if vertex.get("started") and vertex.get("completed") and status != "Cached":
            elapsed = datetime.fromisoformat(vertex["completed"]) - datetime.fromisoformat(vertex["started"])
            duration = f"{elapsed.total_seconds():.2f} s"
        rows.append((label, status, duration))

    count = sum(status == "Cached" for _, status, _ in rows)
    return "\n".join([
        "### Runtime build timings",
        "",
        f"Cache hits: **{count}/{len(rows)}** reported steps. Parallel step durations may overlap.",
        "",
        "| Step | Status | Duration |",
        "| --- | --- | ---: |",
        *(f"| {label} | {status} | {duration} |" for label, status, duration in rows),
    ])


def main():
    print(render(sys.stdin))


if __name__ == "__main__":
    main()
