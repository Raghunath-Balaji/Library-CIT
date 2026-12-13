"""Edition flag (backend). `free` is the default; `full` re-enables the parked paid paths (see ../FUTURE.md)."""
from __future__ import annotations

import os

from fastapi import APIRouter, HTTPException

VALID = ("free", "full")

# Lane routes (paths relative to /v1) that exist only in the full edition: student server APIs replaced by
# client transactions or on-device code in free, plus parked admin routes.
FULL_ONLY_LANE_PATHS = frozenset({
    "/roadmaps/custom-stage",
    "/requests",
    "/requests/mine",
    "/requests/{request_id}/vote",
    "/admin/requests/{request_id}/status",
    "/insights/misses",
    "/admin/insights",
    "/assistant/ask",
    "/admin/assistant/stats",
    "/admin/tech-weekly/draft",
})


def get_edition() -> str:
    raw = os.environ.get("EDITION", "free").strip() or "free"
    if raw not in VALID:
        raise RuntimeError(f"Unknown EDITION {raw!r}; expected one of {VALID}")
    return raw


def is_full() -> bool:
    return get_edition() == "full"


def require_full() -> None:
    """Dependency or guard for code that must never run in the free edition."""
    if not is_full():
        raise HTTPException(status_code=404, detail="not_in_free_edition")


def filter_router(src: APIRouter) -> APIRouter:
    """Copy of a plain lane router without the full-only routes."""
    out = APIRouter()
    out.routes.extend(r for r in src.routes if getattr(r, "path", None) not in FULL_ONLY_LANE_PATHS)
    return out
