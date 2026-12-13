"""Free edition pack storage: gzipped pack bytes in Firestore documents (no Cloud Storage, no billing).

Doc `packs/{name}@v{v}` = {name, v, sha256, rawBytes, gzBytes, nChunks, data}. When the gzipped pack is larger than
CHUNK_BYTES the bytes go to `packs/{name}@v{v}/chunks/{i}` ({i, data}) instead and the parent has `nChunks > 0`, no `data`.
The manifest url is `fs://packs/{name}@v{v}`. Versions older than the newest KEEP are deleted after each upload.
"""
from __future__ import annotations

import gzip
import hashlib
import re

from app.cms.store import CmsStore
from app.packs.builder import PackBlob

COLLECTION = "packs"
CHUNK_BYTES = 750_000  # a Firestore doc is capped at 1 MiB including field names; keep a margin
KEEP = 5
_ID_RE = re.compile(r"^(?P<name>.+)@v(?P<v>\d+)$")


class PackIntegrityError(Exception):
    code = "pack_integrity"


def doc_id(name: str, v: int) -> str:
    return f"{name}@v{v}"


def pack_url(name: str, v: int) -> str:
    return f"fs://{COLLECTION}/{doc_id(name, v)}"


class FirestorePackStorage:
    def __init__(self, store: CmsStore, chunk_bytes: int = CHUNK_BYTES, keep: int = KEEP) -> None:
        self.store, self.chunk_bytes, self.keep = store, chunk_bytes, keep

    def upload(self, name: str, v: int, blob: PackBlob) -> str:
        gz = blob.gz
        did = doc_id(name, v)
        head = {"name": name, "v": v, "sha256": blob.sha256, "rawBytes": len(blob.raw), "gzBytes": len(gz)}
        if len(gz) <= self.chunk_bytes:
            # Chunks of an earlier upload of the same version (a retry) must not outlive a single-doc write.
            self._delete_chunks(did)
            self.store.set(COLLECTION, did, {**head, "nChunks": 0, "data": gz})
        else:
            parts = [gz[i:i + self.chunk_bytes] for i in range(0, len(gz), self.chunk_bytes)]
            for i, part in enumerate(parts):  # chunks first: the head never points at a missing chunk
                self.store.set(f"{COLLECTION}/{did}/chunks", str(i), {"i": i, "data": part})
            self.store.set(COLLECTION, did, {**head, "nChunks": len(parts)})
        self._prune(name, v)
        return pack_url(name, v)

    def read(self, name: str, v: int) -> bytes:
        did = doc_id(name, v)
        head = self.store.get(COLLECTION, did)
        if head is None:
            raise KeyError(f"pack {did} not found")
        n = head.get("nChunks", 0)
        if n:
            data = b"".join(bytes(self.store.get(f"{COLLECTION}/{did}/chunks", str(i))["data"]) for i in range(n))
        else:
            data = bytes(head["data"])
        if hashlib.sha256(gzip.decompress(data)).hexdigest() != head["sha256"]:
            raise PackIntegrityError(f"sha256 mismatch for {did}")
        return data

    def _delete_chunks(self, did: str) -> None:
        for cid in self.store.list_ids(f"{COLLECTION}/{did}/chunks"):
            self.store.delete(f"{COLLECTION}/{did}/chunks", cid)

    def _prune(self, name: str, newest: int) -> None:
        versions = []
        for i in self.store.list_ids(COLLECTION):
            m = _ID_RE.match(i)
            if m and m["name"] == name:
                versions.append(int(m["v"]))
        for v in sorted(versions, reverse=True)[self.keep:]:
            did = doc_id(name, v)
            self._delete_chunks(did)
            self.store.delete(COLLECTION, did)
