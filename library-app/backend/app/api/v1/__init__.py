from fastapi import APIRouter, Depends

from app.api.v1.admin import router as admin_router
from app.api.v1.admin_content import router as admin_content_router
from app.api.v1.admin_packs import router as admin_packs_router
from app.api.v1.lanes import free_router as free_lanes_router
from app.api.v1.lanes import router as lanes_router
from app.api.v1.loans import router as loans_router
from app.auth import CurrentUser, require_user

router = APIRouter()
router.include_router(admin_router, prefix="/admin")
router.include_router(admin_packs_router, prefix="/admin")
router.include_router(admin_content_router, prefix="/admin")
router.include_router(loans_router, prefix="/loans")
router.include_router(lanes_router)  # lane routers (V6 to V9); each lane edits only app/api/v1/lanes/vN.py


@router.get("/me")
def me(user: CurrentUser = Depends(require_user)):
    return {"uid": user.uid, "email": user.email, "role": user.role, **({"clubId": user.club_id} if user.club_id else {})}


def build_router(edition: str) -> APIRouter:
    """The /v1 router for an edition: free has admin, lane admin/content routes and /me, no student server APIs."""
    if edition == "full":
        return router
    r = APIRouter()
    r.include_router(admin_router, prefix="/admin")
    r.include_router(admin_packs_router, prefix="/admin")
    r.include_router(admin_content_router, prefix="/admin")
    r.include_router(free_lanes_router)
    r.add_api_route("/me", me, methods=["GET"])
    return r
