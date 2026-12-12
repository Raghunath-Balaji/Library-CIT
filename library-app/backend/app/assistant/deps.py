"""Process-wide assistant (one per API instance; the API runs at max 1 instance). Tests override `get_assistant`."""
from __future__ import annotations

import os
import threading

from fastapi import Depends

from app.cms.deps import get_pack_storage, get_store

from .index import IndexHolder, StorePackReader
from .service import Assistant

_lock = threading.Lock()
_assistant: Assistant | None = None


def get_assistant(store=Depends(get_store), storage=Depends(get_pack_storage)) -> Assistant:
    global _assistant
    with _lock:
        if _assistant is None:
            from .neural import neural_factory  # optional fine-tuned path; absent weights -> baseline

            _assistant = Assistant(IndexHolder(StorePackReader(store, storage), neural=neural_factory(os.environ)))
        return _assistant
