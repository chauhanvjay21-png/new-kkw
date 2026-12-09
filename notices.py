from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.dependencies import require_roles
from app.excel_db import db

router = APIRouter(prefix="/api/notices", tags=["Notices"])


class NoticePayload(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    message: str = Field(..., min_length=1, max_length=4000)
    priority: str = Field("normal")
    active: bool = True


@router.get("/public")
async def get_public_notices():
    return {"notices": db.list_notices(only_active=True)}


@router.get("")
async def list_notices(user: dict = Depends(require_roles("admin"))):
    return {"notices": db.list_notices(only_active=False)}


@router.post("")
async def create_notice(
    body: NoticePayload,
    user: dict = Depends(require_roles("admin")),
):
    notice = db.add_notice(
        title=body.title,
        message=body.message,
        posted_by=user.get("full_name") or user["user_id"],
        priority=body.priority,
        active=body.active,
    )
    return {"ok": True, "notice": notice}


@router.patch("/{notice_id}/toggle")
async def toggle_notice(
    notice_id: str,
    user: dict = Depends(require_roles("admin")),
):
    try:
        active = db.toggle_notice(notice_id)
        return {"ok": True, "active": active}
    except KeyError:
        raise HTTPException(status_code=404, detail="Notice not found")


@router.delete("/{notice_id}")
async def delete_notice(
    notice_id: str,
    user: dict = Depends(require_roles("admin")),
):
    try:
        db.delete_notice(notice_id)
        return {"ok": True}
    except KeyError:
        raise HTTPException(status_code=404, detail="Notice not found")
