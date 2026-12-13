import importlib.util
import json
import os
import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from test_catalog_model import make_workbook  # noqa: E402

pytestmark = [pytest.mark.emulator,
              pytest.mark.skipif(not os.environ.get("FIRESTORE_EMULATOR_HOST"), reason="needs Firestore emulator")]

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "first_load.py"
spec = importlib.util.spec_from_file_location("first_load_em", SCRIPT)
fl = importlib.util.module_from_spec(spec)
sys.modules["first_load_em"] = fl
spec.loader.exec_module(fl)

COLS = ("books", "titles", "availability", "meta", "shelves", "config", "shelfModel", "locationEvents", "placementRuns", "topics")


@pytest.fixture
def client():
    from google.auth.credentials import AnonymousCredentials
    from google.cloud import firestore

    c = firestore.Client(project="demo-library", credentials=AnonymousCredentials())
    for col in COLS:
        for d in c.collection(col).stream():
            d.reference.delete()
    return c


def test_first_load_into_the_emulator_then_a_rerun_writes_nothing(tmp_path, capsys, client):
    xlsx = tmp_path / "c.xlsx"
    make_workbook(xlsx)
    argv = ["--xlsx", str(xlsx), "--books-json", "", "--out", str(tmp_path / "out"), "--fresh"]
    assert fl.main(argv) == 0
    first = json.loads(capsys.readouterr().out)
    assert first["done"] and first["reads"] == 1
    assert client.collection("books").document("LIB1:ACC-1").get().to_dict()["loc"]["source"] == "seed"
    assert client.collection("titles").document("T1").get().to_dict()["locMemory"]["home"]["shelfId"]
    assert client.collection("availability").document("ece").get().to_dict()["counts"] == {"T1": 2}
    assert client.collection("topics").count().get()[0][0].value > 300
    assert client.collection("meta").document("firstLoad").get().to_dict()["done"] is True
    assert fl.main(argv) == 0
    assert json.loads(capsys.readouterr().out)["writesThisRun"] == 0
