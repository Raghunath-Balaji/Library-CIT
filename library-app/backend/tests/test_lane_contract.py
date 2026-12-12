"""The parallel-lane contract: marked sections exist, the aggregators never import a lane file by name in shared code."""
import re
import subprocess
from pathlib import Path

APP = Path(__file__).resolve().parents[2]


def test_marker_pairs_exist_once_per_lane():
    for rel, pre in (("backend/app/api/internal/__init__.py", "#"), ("firestore.rules.tmpl", "//")):
        text = (APP / rel).read_text()
        for v in (6, 7, 8, 9):
            assert len(re.findall(rf"{re.escape(pre)} --- V{v} begin ---", text)) == 1, (rel, v)
            assert len(re.findall(rf"{re.escape(pre)} --- V{v} end ---", text)) == 1, (rel, v)
            assert text.index(f"--- V{v} begin") < text.index(f"--- V{v} end")


def test_rules_markers_sit_before_the_catch_all_and_rules_still_build(tmp_path):
    text = (APP / "firestore.rules.tmpl").read_text()
    assert text.index("--- V9 end ---") < text.index("match /{document=**}")
    r = subprocess.run(["node", str(APP / "scripts/build-rules.cjs"), "--domain", "college.edu", "--out", str(tmp_path)],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert "--- V6 begin ---" in (tmp_path / "firestore.rules").read_text()


def test_lanes_do_not_import_each_other():
    for pkg in ("backend/app/api/v1/lanes", "backend/app/packs/kinds"):
        for f in (APP / pkg).glob("v*.py"):
            others = [v for v in "6789" if f"v{v}" != f.stem]
            src = f.read_text()
            assert not any(re.search(rf"\.v{v}\b", src) for v in others), f.name


def test_v1_router_includes_the_lane_aggregator():
    assert "lanes_router" in (APP / "backend/app/api/v1/__init__.py").read_text()
