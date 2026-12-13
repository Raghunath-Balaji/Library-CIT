import gzip
import hashlib
import os

import pytest

from app.cms.store import MemoryStore
from app.packs.builder import PackBlob, encode_pack
from app.packs.content import build_pack
from app.packs.firestore_storage import CHUNK_BYTES, FirestorePackStorage, PackIntegrityError, pack_url
from app.packs.publisher import Publisher


def blob_of(raw: bytes) -> PackBlob:
    return PackBlob(raw=raw, gz=gzip.compress(raw, 9, mtime=0), sha256=hashlib.sha256(raw).hexdigest(), bytes=len(raw), rows=0)


def test_one_kb_pack_round_trips_as_a_single_doc():
    st, store = None, MemoryStore()
    st = FirestorePackStorage(store)
    b = blob_of(b'{"rows":[]}' + b" " * 1000)
    url = st.upload("hub", 1, b)
    assert url == "fs://packs/hub@v1" == pack_url("hub", 1)
    doc = store.get("packs", "hub@v1")
    assert doc["nChunks"] == 0 and doc["gzBytes"] == len(b.gz) and doc["rawBytes"] == len(b.raw) and doc["sha256"] == b.sha256
    assert st.read("hub", 1) == b.gz
    assert store.list_ids("packs/hub@v1/chunks") == []


def test_two_mb_incompressible_pack_is_chunked_under_the_doc_limit():
    store = MemoryStore()
    st = FirestorePackStorage(store)
    b = blob_of(os.urandom(2_000_000))
    st.upload("catalog", 3, b)
    head = store.get("packs", "catalog@v3")
    n = -(-len(b.gz) // CHUNK_BYTES)
    assert head["nChunks"] == n and n >= 3 and "data" not in head
    for i in range(n):
        assert len(store.get("packs/catalog@v3/chunks", str(i))["data"]) <= CHUNK_BYTES
    assert st.read("catalog", 3) == b.gz


def test_chunk_boundary_exact_and_one_over():
    store = MemoryStore()
    st = FirestorePackStorage(store, chunk_bytes=100)
    exact = PackBlob(raw=b"r", gz=b"x" * 100, sha256="s", bytes=1, rows=0)
    st.upload("a", 1, exact)  # not valid gzip; only the layout is checked here
    assert store.get("packs", "a@v1")["nChunks"] == 0
    over = PackBlob(raw=b"r", gz=b"x" * 101, sha256="s", bytes=1, rows=0)
    st.upload("a", 2, over)
    assert store.get("packs", "a@v2")["nChunks"] == 2
    assert len(store.get("packs/a@v2/chunks", "1")["data"]) == 1


def test_sha_mismatch_is_detected_on_read():
    store = MemoryStore()
    st = FirestorePackStorage(store)
    st.upload("hub", 1, blob_of(b"hello"))
    store.set("packs", "hub@v1", {"sha256": "0" * 64}, merge=True)
    with pytest.raises(PackIntegrityError):
        st.read("hub", 1)


def test_missing_pack_raises_key_error():
    with pytest.raises(KeyError):
        FirestorePackStorage(MemoryStore()).read("hub", 9)


def test_prune_keeps_the_newest_five_and_their_chunks_go_with_old_versions():
    store = MemoryStore()
    st = FirestorePackStorage(store, chunk_bytes=50)
    for v in range(1, 9):
        st.upload("hub", v, blob_of(os.urandom(200) + bytes([v])))
        st.upload("other", v, blob_of(b"o" * 10))
    assert [i for i in store.list_ids("packs") if i.startswith("hub@")] == [f"hub@v{v}" for v in range(4, 9)]
    assert store.list_ids("packs/hub@v1/chunks") == [] and store.list_ids("packs/hub@v3/chunks") == []
    assert store.list_ids("packs/hub@v4/chunks") != []
    assert len([i for i in store.list_ids("packs") if i.startswith("other@")]) == 5


def test_publisher_publish_and_rollback_through_firestore_storage():
    store = MemoryStore()
    ticks = iter(f"2026-12-12T00:00:{i:02d}Z" for i in range(1, 60))
    p = Publisher(store, FirestorePackStorage(store), lambda: next(ticks))
    for n in range(1, 8):
        p.publish_pack("hub", build_pack("hub", [{"id": f"r{n2}"} for n2 in range(n)]))
    m = store.get("meta", "manifest")["packs"]["hub"]
    assert m["v"] == 7 and m["url"] == "fs://packs/hub@v7"
    r = p.rollback("hub", 5)
    assert r["v"] == 5
    m = store.get("meta", "manifest")["packs"]["hub"]
    assert m["url"] == "fs://packs/hub@v5" and m["sha256"] == encode_pack(build_pack("hub", [{"id": f"r{i}"} for i in range(5)])).sha256
    # the rolled-back-to pack is still readable and decodes to the same content
    assert hashlib.sha256(gzip.decompress(FirestorePackStorage(store).read("hub", 5))).hexdigest() == m["sha256"]


def test_free_edition_dependency_returns_firestore_storage(monkeypatch):
    from app.cms.deps import get_pack_storage
    from tests.conftest import make_settings

    s = get_pack_storage(make_settings(edition="free"), MemoryStore())
    assert isinstance(s, FirestorePackStorage)
