"""The free edition's `assistant` pack: trained weights as sparse int8 (size gate, determinism, quantisation fidelity)."""
import base64
import json

import pytest

from app.assistant.classifier import features
from app.assistant.corpus import build_corpus
from app.assistant.devpacks import real_packs
from app.assistant.intents import INTENTS
from app.assistant.lexicon import Lexicon
from app.assistant.model import train_baseline
from app.assistant.packbuild import build_assistant_pack, dequantize, predict_quantized, seed_hash
from app.assistant.synth import generate
from app.cms.store import MemoryStore
from app.packs.builder import encode_pack
from app.packs.rebuild import build_named_pack, is_known


@pytest.fixture(scope="module")
def world():
    packs = real_packs()
    return packs, build_assistant_pack(packs)


def test_pack_is_deterministic_and_within_the_size_gate(world):
    packs, pack = world
    blob = encode_pack(pack)
    assert encode_pack(build_assistant_pack(packs)).sha256 == blob.sha256  # same data, same bytes
    assert len(blob.gz) <= 300_000, f"assistant pack {len(blob.gz)} B gz is over the 300 KB gate (switch to on-device training)"
    row = pack["rows"][0]
    assert row["intents"] == list(INTENTS) and row["seedHash"] == seed_hash() and row["n"] > 1000
    assert pack["kind"] == "assistant" and len(pack["rows"]) == 1


def test_pack_is_valid_json_with_the_documented_encoding(world):
    row = world[1]["rows"][0]
    json.loads(json.dumps(world[1]))
    assert len(base64.b64decode(row["ids"])) == 2 * row["n"]
    assert len(base64.b64decode(row["q"])) == row["n"] * len(INTENTS)
    ids = [h for h in dequantize(row)]
    assert ids == sorted(ids) and all(0 <= h < row["buckets"] for h in ids)


def test_quantised_prediction_keeps_the_float_intent_on_training_text(world):
    packs, pack = world
    corpus = build_corpus(packs)
    lex = Lexicon(corpus)
    clf, _ = train_baseline(corpus, lex)
    rows = generate(corpus, lex, frozenset())
    same = sum(1 for t, _ in rows if predict_quantized(pack["rows"][0], features(t))[0][0] == clf.predict(t)[0][0])
    assert same / len(rows) >= 0.995, same / len(rows)


def test_rebuild_route_knows_the_pack_and_builds_from_a_store():
    assert is_known("assistant")
    pack = build_named_pack("assistant", MemoryStore())  # empty library: trains on the seed phrasings alone
    assert pack["kind"] == "assistant" and pack["rows"][0]["trainRows"] > 0
