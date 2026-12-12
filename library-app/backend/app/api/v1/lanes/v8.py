from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.auth import CurrentUser, require_roles, require_user
from app.cms.deps import get_cms_service
from app.ops.deps import get_now
from app.roadmaps import service as roadmap_service
from app.roadmaps.custom import CustomStageError, add_custom_stage

# Routes of lane V8: declare full paths here; mounted under /v1. The lane owns this file.
router = APIRouter()
require_staff = require_roles("admin", "editor")


@router.post("/admin/roadmaps/recompute")
def recompute_suggestions(user: CurrentUser = Depends(require_staff), svc=Depends(get_cms_service),
                          now: datetime = Depends(get_now)):
    """Recompute book suggestions and coverage of every roadmap now; returns the per-stage report for the admin screen."""
    return roadmap_service.recompute(svc.store, svc.publisher, now.year, actor=user.uid)


class CustomStageBody(BaseModel):
    roadmapId: str
    title: str
    afterStageId: str | None = None


def _err(exc: CustomStageError) -> JSONResponse:
    headers = {"Retry-After": str(exc.extra["retryAfter"])} if "retryAfter" in exc.extra else None
    return JSONResponse(status_code=exc.status, content={"detail": exc.code, **exc.extra}, headers=headers)


@router.post("/roadmaps/custom-stage")
def custom_stage(body: CustomStageBody, user: CurrentUser = Depends(require_user), svc=Depends(get_cms_service),
                 now: datetime = Depends(get_now)):
    """A student adds a private stage (at most 5 per roadmap) and gets suggested library books with live availability."""
    try:
        return add_custom_stage(svc.store, svc.publisher, user.uid, body.roadmapId, body.title, body.afterStageId, now)
    except CustomStageError as exc:
        return _err(exc)
