from fastapi import APIRouter

from app.api.v1.lanes.v6 import router as v6
from app.api.v1.lanes.v7 import router as v7
from app.api.v1.lanes.v8 import router as v8
from app.api.v1.lanes.v9 import router as v9
from app.edition import filter_router

# Never edited by a lane: each lane fills its own vN.py router.
router = APIRouter()
for _r in (v6, v7, v8, v9):
    router.include_router(_r)

# Free edition: the same lanes minus the full-only routes (see app/edition.py).
free_router = APIRouter()
for _r in (v6, v7, v8, v9):
    free_router.include_router(filter_router(_r))
