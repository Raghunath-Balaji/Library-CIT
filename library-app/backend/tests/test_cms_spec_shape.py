import json
from pathlib import Path

from app.cms.specs import PARKED_SETTINGS, describe_specs
from app.edition import is_full

SHAPE = Path(__file__).resolve().parents[2] / "seed" / "fixtures" / "cms-spec-shape.json"


def test_python_specs_match_the_committed_shape_generated_from_the_typescript_specs():
    committed = json.loads(SHAPE.read_text())
    if not is_full():  # the committed shape is the full edition's; free omits the paid-assistant settings fields
        committed["settings"]["fields"] = [f for f in committed["settings"]["fields"] if f["key"] not in PARKED_SETTINGS]
    mine = json.loads(json.dumps(describe_specs()))
    assert mine == committed, "specs drifted: fix backend/app/cms/specs.py or regenerate with UPDATE_SPEC_SHAPE=1 npx jest src/cms/__tests__/specShape.test.ts"
