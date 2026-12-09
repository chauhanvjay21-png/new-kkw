from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field

from app.dependencies import require_roles
from app.excel_db import db

router = APIRouter(prefix="/api/users", tags=["Users"])


class CreateUserPayload(BaseModel):
    user_id: str = Field(..., min_length=3, max_length=80)
    password: str = Field(..., min_length=6, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=150)
    role: str = Field(..., pattern="^(admin|principal|staff|volunteer)$")
    college_code: str = Field("all", max_length=60)
    email: EmailStr


@router.get("")
async def list_users(user: dict = Depends(require_roles("admin"))):
    return {"users": db.list_users(include_hash=False)}


@router.post("")
async def create_user(
    body: CreateUserPayload,
    user: dict = Depends(require_roles("admin")),
):
    try:
        created = db.create_user(body.model_dump(), created_by=user["user_id"])
        return {"ok": True, "user": created}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.patch("/{target_user_id}/toggle")
async def toggle_user(
    target_user_id: str,
    user: dict = Depends(require_roles("admin")),
):
    if target_user_id.lower() == user["user_id"].lower():
        raise HTTPException(status_code=400, detail="You cannot disable your own account.")
    try:
        active = db.toggle_user_active(target_user_id)
        return {"ok": True, "active": active}
    except KeyError:
        raise HTTPException(status_code=404, detail="User not found")
