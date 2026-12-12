from datetime import datetime

from fastapi import APIRouter, Depends

from app.auth import CurrentUser, require_roles
from app.cms.deps import get_cms_service
from app.ops.deps import get_now
from app.roadmaps import service as roadmap_service

# Routes of lane V8: declare full paths here; mounted under /v1. The lane owns this file.
router = APIRouter()
require_staff = require_roles("admin", "editor")


@router.post("/admin/roadmaps/recompute")
def recompute_suggestions(user: CurrentUser = Depends(require_staff), svc=Depends(get_cms_service),
                          now: datetime = Depends(get_now)):
    """Recompute book suggestions and coverage of every roadmap now; returns the per-stage report for the admin screen."""
    return roadmap_service.recompute(svc.store, svc.publisher, now.year, actor=user.uid)
