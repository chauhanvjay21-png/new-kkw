from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.dependencies import get_current_user, require_roles
from app.excel_db import db

router = APIRouter(prefix="/api", tags=["Papers & Dashboard"])


class PaperPayload(BaseModel):
    title: str = Field(..., min_length=1, max_length=250)
    type: str = Field("regular")
    category: Optional[str] = None
    university: str = Field("MPKV Rahuri", min_length=1, max_length=120)
    year: str = Field(..., min_length=2, max_length=30)
    semester: str = Field(..., min_length=1, max_length=10)
    course: list[str] = Field(..., min_length=1)
    pdf_url: str = Field("", max_length=1000)


@router.get("/dashboard")
async def get_dashboard(user: dict = Depends(get_current_user)):
    papers = db.list_papers(college_code=user["college_code"], role=user["role"])
    total = len(papers)
    available = sum(1 for p in papers if p.get("pdf_url"))
    coming_soon = total - available
    recent = sorted(
        papers,
        key=lambda p: (str(p.get("year") or ""), int(p["semester"]) if str(p.get("semester", "")).isdigit() else 0),
        reverse=True,
    )[:8]
    return {
        "stats": {
            "total": total,
            "available": available,
            "coming_soon": coming_soon,
            "my_college": total,
        },
        "recent": recent,
        "papers": papers,
    }


@router.get("/papers")
async def get_papers(user: dict = Depends(get_current_user)):
    papers = db.list_papers(college_code=user["college_code"], role=user["role"])
    return {"papers": papers}


@router.post("/papers")
async def add_paper(
    body: PaperPayload,
    user: dict = Depends(require_roles("admin", "principal", "staff", "volunteer")),
):
    paper = db.add_paper(body.model_dump())
    return {"ok": True, "paper": paper}


@router.put("/papers/{paper_id}")
async def edit_paper(
    paper_id: str,
    body: PaperPayload,
    user: dict = Depends(require_roles("admin", "principal", "staff")),
):
    try:
        paper = db.edit_paper(paper_id, body.model_dump())
        return {"ok": True, "paper": paper}
    except KeyError:
        raise HTTPException(status_code=404, detail="Paper not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/papers/{paper_id}")
async def delete_paper(
    paper_id: str,
    user: dict = Depends(require_roles("admin", "principal", "staff")),
):
    try:
        db.delete_paper(paper_id)
        return {"ok": True}
    except KeyError:
        raise HTTPException(status_code=404, detail="Paper not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/sync/apps-script")
async def sync_from_apps_script(
    apps_script_token: Optional[str] = None,
    user: dict = Depends(require_roles("admin")),
):
    """Admin-triggered sync pulling existing data from Google Apps Script into Excel DB."""
    try:
        result = await db.sync_from_apps_script(admin_token=apps_script_token)
        return {"ok": True, **result}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Sync failed: {exc}")
