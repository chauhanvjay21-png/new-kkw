import logging
import os
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock
from typing import Any, Optional

import httpx
import openpyxl
from openpyxl import Workbook

from app.config import settings
from app.security import hash_password

logger = logging.getLogger("kkw.excel_db")

COURSE_LABELS = {
    "bsc_hons_agri": "B.Sc (Hons) Agriculture",
    "bsc_hons_abm": "B.Sc (Hons) ABM",
    "bsc_hons_horti": "B.Sc (Hons) Horticulture",
    "btech_agri_engg": "B.Tech Agril. Engineering",
    "btech_biotech": "B.Tech Biotechnology",
    "btech_food": "B.Tech Food Technology",
}

TYPE_TO_SHEET = {
    "regular": "Papers",
    "midterm": "Mid Term",
    "supplementary": "Supplementary",
}

SHEET_HEADERS = {
    "Papers": ["Title", "University", "Year", "Course", "Course_Name", "Semester", "PDF_URL"],
    "Mid Term": ["Title", "University", "Year", "Course", "Course_Name", "Semester", "PDF_URL"],
    "Supplementary": ["Title", "University", "Year", "Course", "Course_Name", "Semester", "PDF_URL"],
    "Users": [
        "user_id",
        "password_hash",
        "role",
        "college_code",
        "full_name",
        "email",
        "created_by",
        "created_at",
        "active",
    ],
    "sessions": [
        "session_id",
        "user_id",
        "full_name",
        "role",
        "college_code",
        "login_time",
        "logout_time",
        "token",
        "active",
        "user_agent",
    ],
    "notice": ["id", "title", "message", "posted_by", "posted_at", "active", "priority"],
}


def normalize_type(raw: Any) -> str:
    v = str(raw or "regular").strip().lower()
    if v in ("midterm", "mid term", "mid-term", "mid"):
        return "midterm"
    if v in ("supplementary", "supplement", "supp"):
        return "supplementary"
    return "regular"


def _parse_bool(val: Any, default: bool = True) -> bool:
    if isinstance(val, bool):
        return val
    if val is None or str(val).strip() == "":
        return default
    return str(val).strip().lower() not in ("false", "0", "no", "disabled")


def _parse_courses(raw: Any) -> list[str]:
    if isinstance(raw, list):
        return [str(c).strip() for c in raw if str(c).strip()]
    return [c.strip() for c in str(raw or "").split(",") if c.strip()]


def _format_course_names(courses: list[str]) -> str:
    return ", ".join(COURSE_LABELS.get(c, c) for c in courses)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class ExcelDatabase:
    """Thread-safe Excel (.xlsx) database with in-memory TTL caching and atomic saves."""

    def __init__(self, path: Path):
        self.path = path
        self._lock = RLock()
        self._cache: dict[str, tuple[float, Any]] = {}
        self.ensure_workbook()

    def _get_cached(self, key: str) -> Optional[Any]:
        with self._lock:
            entry = self._cache.get(key)
            if not entry:
                return None
            expires_at, data = entry
            if time.time() > expires_at:
                del self._cache[key]
                return None
            return data

    def _set_cached(self, key: str, data: Any) -> Any:
        with self._lock:
            self._cache[key] = (time.time() + settings.CACHE_TTL_SECONDS, data)
            return data

    def invalidate_cache(self, prefix: Optional[str] = None) -> None:
        with self._lock:
            if not prefix:
                self._cache.clear()
                return
            for k in list(self._cache.keys()):
                if k.startswith(prefix):
                    del self._cache[k]

    def _save_workbook_atomic(self, wb: Workbook) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self.path.with_suffix(".tmp.xlsx")
        wb.save(tmp_path)
        os.replace(tmp_path, self.path)

    def ensure_workbook(self) -> None:
        with self._lock:
            if self.path.exists():
                return
            wb = Workbook()
            first = True
            for sheet_name, headers in SHEET_HEADERS.items():
                ws = wb.active if first else wb.create_sheet(title=sheet_name)
                if first:
                    ws.title = sheet_name
                    first = False
                ws.append(headers)
                ws.freeze_panes = "A2"

            # Seed initial demo admin account (change password immediately in production!)
            users_ws = wb["Users"]
            users_ws.append(
                [
                    "admin.kkw",
                    hash_password("Admin@123"),
                    "admin",
                    "all",
                    "Portal Administrator",
                    "admin@kkwagh.edu.in",
                    "system",
                    _now_iso(),
                    "TRUE",
                ]
            )
            self._save_workbook_atomic(wb)
            logger.info("Created new Excel database at %s (default admin: admin.kkw / Admin@123)", self.path)

    def _open(self, read_only: bool = False) -> Workbook:
        self.ensure_workbook()
        return openpyxl.load_workbook(self.path, read_only=read_only, data_only=True)

    def _ensure_sheet(self, wb: Workbook, sheet_name: str):
        if sheet_name in wb.sheetnames:
            return wb[sheet_name]
        ws = wb.create_sheet(title=sheet_name)
        if sheet_name in SHEET_HEADERS:
            ws.append(SHEET_HEADERS[sheet_name])
        return ws

    # ─── Papers CRUD ─────────────────────────────────────────────────────────

    def list_papers(self, college_code: Optional[str] = None, role: str = "admin") -> list[dict]:
        cached = self._get_cached("papers:all")
        if cached is None:
            with self._lock:
                wb = self._open(read_only=True)
                papers: list[dict] = []
                try:
                    for p_type, sheet_name in TYPE_TO_SHEET.items():
                        if sheet_name not in wb.sheetnames:
                            continue
                        ws = wb[sheet_name]
                        rows = list(ws.iter_rows(values_only=True))
                        if not rows:
                            continue
                        headers = [str(h or "").strip() for h in rows[0]]
                        col_idx = {h.lower(): i for i, h in enumerate(headers)}
                        for row_num, row in enumerate(rows[1:], start=2):
                            title = row[col_idx.get("title", 0)] if len(row) > col_idx.get("title", 0) else None
                            if not title or not str(title).strip():
                                continue
                            courses = _parse_courses(row[col_idx.get("course", 3)] if len(row) > 3 else "")
                            sem_val = row[col_idx.get("semester", 5)] if len(row) > 5 else ""
                            pdf_val = row[col_idx.get("pdf_url", 6)] if len(row) > 6 else ""
                            papers.append(
                                {
                                    "id": f"{p_type}:{row_num}",
                                    "row_num": row_num,
                                    "type": p_type,
                                    "category": p_type,
                                    "title": str(title).strip(),
                                    "university": str(row[col_idx.get("university", 1)] or "").strip(),
                                    "year": str(row[col_idx.get("year", 2)] or "").strip(),
                                    "course": courses,
                                    "course_name": str(row[col_idx.get("course_name", 4)] or "").strip()
                                    or _format_course_names(courses),
                                    "semester": str(sem_val if sem_val is not None else "").strip(),
                                    "pdf_url": str(pdf_val or "").strip(),
                                }
                            )
                finally:
                    wb.close()
                cached = self._set_cached("papers:all", papers)

        # Scope by college_code if user is not admin and not 'all'
        if role != "admin" and college_code and college_code != "all":
            return [p for p in cached if college_code in p["course"] or not p["course"]]
        return list(cached)

    def add_paper(self, data: dict) -> dict:
        p_type = normalize_type(data.get("type") or data.get("category"))
        sheet_name = TYPE_TO_SHEET[p_type]
        courses = _parse_courses(data.get("course", []))
        course_str = ", ".join(courses)
        course_name = _format_course_names(courses)

        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, sheet_name)
                ws.append(
                    [
                        data["title"].strip(),
                        data.get("university", "MPKV Rahuri").strip(),
                        str(data.get("year", "")).strip(),
                        course_str,
                        course_name,
                        str(data.get("semester", "")).strip(),
                        data.get("pdf_url", "").strip(),
                    ]
                )
                row_num = ws.max_row
                self._save_workbook_atomic(wb)
            finally:
                wb.close()
            self.invalidate_cache("papers:")

        return {
            "id": f"{p_type}:{row_num}",
            "type": p_type,
            "title": data["title"].strip(),
            "university": data.get("university", "MPKV Rahuri").strip(),
            "year": str(data.get("year", "")).strip(),
            "course": courses,
            "course_name": course_name,
            "semester": str(data.get("semester", "")).strip(),
            "pdf_url": data.get("pdf_url", "").strip(),
        }

    def edit_paper(self, paper_id: str, data: dict) -> dict:
        if ":" not in paper_id:
            raise ValueError("Invalid paper id")
        old_type, row_str = paper_id.split(":", 1)
        old_type = normalize_type(old_type)
        row_num = int(row_str)
        new_type = normalize_type(data.get("type") or data.get("category") or old_type)

        courses = _parse_courses(data.get("course", []))
        course_str = ", ".join(courses)
        course_name = _format_course_names(courses)
        row_values = [
            data["title"].strip(),
            data.get("university", "MPKV Rahuri").strip(),
            str(data.get("year", "")).strip(),
            course_str,
            course_name,
            str(data.get("semester", "")).strip(),
            data.get("pdf_url", "").strip(),
        ]

        with self._lock:
            wb = self._open()
            try:
                old_ws = self._ensure_sheet(wb, TYPE_TO_SHEET[old_type])
                if row_num < 2 or row_num > old_ws.max_row:
                    raise KeyError("Paper not found")

                if new_type == old_type:
                    for col_i, val in enumerate(row_values, start=1):
                        old_ws.cell(row=row_num, column=col_i, value=val)
                    final_id = f"{new_type}:{row_num}"
                else:
                    # Move row across category sheets
                    old_ws.delete_rows(row_num, 1)
                    new_ws = self._ensure_sheet(wb, TYPE_TO_SHEET[new_type])
                    new_ws.append(row_values)
                    final_id = f"{new_type}:{new_ws.max_row}"

                self._save_workbook_atomic(wb)
            finally:
                wb.close()
            self.invalidate_cache("papers:")

        return {"id": final_id, "type": new_type, **data, "course": courses, "course_name": course_name}

    def delete_paper(self, paper_id: str) -> None:
        if ":" not in paper_id:
            raise ValueError("Invalid paper id")
        p_type, row_str = paper_id.split(":", 1)
        p_type = normalize_type(p_type)
        row_num = int(row_str)

        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, TYPE_TO_SHEET[p_type])
                if row_num < 2 or row_num > ws.max_row:
                    raise KeyError("Paper not found")
                ws.delete_rows(row_num, 1)
                self._save_workbook_atomic(wb)
            finally:
                wb.close()
            self.invalidate_cache("papers:")

    # ─── Users CRUD ──────────────────────────────────────────────────────────

    def list_users(self, include_hash: bool = False) -> list[dict]:
        cache_key = "users:with_hash" if include_hash else "users:safe"
        cached = self._get_cached(cache_key)
        if cached is not None:
            return list(cached)

        with self._lock:
            wb = self._open(read_only=True)
            users: list[dict] = []
            try:
                if "Users" in wb.sheetnames:
                    ws = wb["Users"]
                    rows = list(ws.iter_rows(values_only=True))
                    for row_num, row in enumerate(rows[1:], start=2):
                        if not row or not row[0]:
                            continue
                        u = {
                            "row_num": row_num,
                            "user_id": str(row[0]).strip(),
                            "role": str(row[2] or "staff").strip().lower(),
                            "college_code": str(row[3] or "all").strip(),
                            "full_name": str(row[4] or "").strip(),
                            "email": str(row[5] or "").strip(),
                            "created_by": str(row[6] or "").strip(),
                            "created_at": str(row[7] or "").strip(),
                            "active": _parse_bool(row[8] if len(row) > 8 else True, True),
                        }
                        if include_hash:
                            u["password_hash"] = str(row[1] or "").strip()
                        users.append(u)
            finally:
                wb.close()
            return list(self._set_cached(cache_key, users))

    def find_user_by_id(self, user_id: str) -> Optional[dict]:
        target = user_id.strip().lower()
        for u in self.list_users(include_hash=True):
            if u["user_id"].lower() == target:
                return u
        return None

    def find_users_by_email(self, email: str) -> list[dict]:
        target = email.strip().lower()
        return [u for u in self.list_users(include_hash=True) if u["email"].lower() == target]

    def create_user(self, data: dict, created_by: str) -> dict:
        uid = data["user_id"].strip()
        if self.find_user_by_id(uid):
            raise ValueError(f"User ID '{uid}' already exists")

        now = _now_iso()
        pw_hash = hash_password(data["password"])
        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, "Users")
                ws.append(
                    [
                        uid,
                        pw_hash,
                        data["role"].strip().lower(),
                        data.get("college_code", "all").strip(),
                        data["full_name"].strip(),
                        data.get("email", "").strip(),
                        created_by,
                        now,
                        "TRUE",
                    ]
                )
                self._save_workbook_atomic(wb)
            finally:
                wb.close()
            self.invalidate_cache("users:")

        return {
            "user_id": uid,
            "role": data["role"].strip().lower(),
            "college_code": data.get("college_code", "all").strip(),
            "full_name": data["full_name"].strip(),
            "email": data.get("email", "").strip(),
            "active": True,
            "created_at": now,
        }

    def update_user_password_hash(self, user_id: str, new_hash: str) -> bool:
        target = user_id.strip().lower()
        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, "Users")
                for row_num in range(2, ws.max_row + 1):
                    cell_uid = str(ws.cell(row=row_num, column=1).value or "").strip().lower()
                    if cell_uid == target:
                        ws.cell(row=row_num, column=2, value=new_hash)
                        self._save_workbook_atomic(wb)
                        self.invalidate_cache("users:")
                        return True
            finally:
                wb.close()
        return False

    def toggle_user_active(self, user_id: str) -> bool:
        target = user_id.strip().lower()
        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, "Users")
                for row_num in range(2, ws.max_row + 1):
                    cell_uid = str(ws.cell(row=row_num, column=1).value or "").strip().lower()
                    if cell_uid == target:
                        curr = _parse_bool(ws.cell(row=row_num, column=9).value, True)
                        new_state = not curr
                        ws.cell(row=row_num, column=9, value="TRUE" if new_state else "FALSE")
                        self._save_workbook_atomic(wb)
                        self.invalidate_cache("users:")
                        return new_state
            finally:
                wb.close()
        raise KeyError("User not found")

    # ─── Sessions Logging ────────────────────────────────────────────────────

    def log_session_login(self, user: dict, token: str, user_agent: str = "") -> str:
        session_id = str(uuid.uuid4())
        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, "sessions")
                ws.append(
                    [
                        session_id,
                        user["user_id"],
                        user.get("full_name", ""),
                        user.get("role", ""),
                        user.get("college_code", ""),
                        _now_iso(),
                        "",
                        token,
                        "TRUE",
                        user_agent[:200],
                    ]
                )
                self._save_workbook_atomic(wb)
            finally:
                wb.close()
        return session_id

    def log_session_logout(self, token: str) -> None:
        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, "sessions")
                for row_num in range(ws.max_row, 1, -1):
                    row_token = str(ws.cell(row=row_num, column=8).value or "").strip()
                    if row_token == token:
                        ws.cell(row=row_num, column=7, value=_now_iso())
                        ws.cell(row=row_num, column=9, value="FALSE")
                        self._save_workbook_atomic(wb)
                        return
            finally:
                wb.close()

    # ─── Notices CRUD ────────────────────────────────────────────────────────

    def list_notices(self, only_active: bool = False) -> list[dict]:
        cached = self._get_cached("notices:all")
        if cached is None:
            with self._lock:
                wb = self._open(read_only=True)
                notices: list[dict] = []
                try:
                    if "notice" in wb.sheetnames:
                        ws = wb["notice"]
                        rows = list(ws.iter_rows(values_only=True))
                        for row_num, row in enumerate(rows[1:], start=2):
                            if not row or not (row[0] or row[1]):
                                continue
                            notices.append(
                                {
                                    "id": str(row[0] or f"notice-{row_num}").strip(),
                                    "title": str(row[1] or "").strip(),
                                    "message": str(row[2] or "").strip(),
                                    "posted_by": str(row[3] or "").strip(),
                                    "posted_at": str(row[4] or "").strip(),
                                    "active": _parse_bool(row[5] if len(row) > 5 else True, True),
                                    "priority": str(row[6] or "normal").strip().lower(),
                                }
                            )
                finally:
                    wb.close()
                notices.reverse()  # newest first
                cached = self._set_cached("notices:all", notices)

        if only_active:
            return [n for n in cached if n["active"]]
        return list(cached)

    def add_notice(self, title: str, message: str, posted_by: str, priority: str = "normal", active: bool = True) -> dict:
        notice_id = f"N-{uuid.uuid4().hex[:10].upper()}"
        now = _now_iso()
        pri = "high" if str(priority).lower() == "high" else "normal"
        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, "notice")
                ws.append(
                    [
                        notice_id,
                        title.strip(),
                        message.strip(),
                        posted_by,
                        now,
                        "TRUE" if active else "FALSE",
                        pri,
                    ]
                )
                self._save_workbook_atomic(wb)
            finally:
                wb.close()
            self.invalidate_cache("notices:")

        return {
            "id": notice_id,
            "title": title.strip(),
            "message": message.strip(),
            "posted_by": posted_by,
            "posted_at": now,
            "active": active,
            "priority": pri,
        }

    def toggle_notice(self, notice_id: str) -> bool:
        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, "notice")
                for row_num in range(2, ws.max_row + 1):
                    cid = str(ws.cell(row=row_num, column=1).value or "").strip()
                    if cid == notice_id:
                        curr = _parse_bool(ws.cell(row=row_num, column=6).value, True)
                        new_state = not curr
                        ws.cell(row=row_num, column=6, value="TRUE" if new_state else "FALSE")
                        self._save_workbook_atomic(wb)
                        self.invalidate_cache("notices:")
                        return new_state
            finally:
                wb.close()
        raise KeyError("Notice not found")

    def delete_notice(self, notice_id: str) -> None:
        with self._lock:
            wb = self._open()
            try:
                ws = self._ensure_sheet(wb, "notice")
                for row_num in range(2, ws.max_row + 1):
                    cid = str(ws.cell(row=row_num, column=1).value or "").strip()
                    if cid == notice_id:
                        ws.delete_rows(row_num, 1)
                        self._save_workbook_atomic(wb)
                        self.invalidate_cache("notices:")
                        return
            finally:
                wb.close()
        raise KeyError("Notice not found")

    # ─── Optional Google Apps Script Bridge Sync ─────────────────────────────

    async def sync_from_apps_script(self, admin_token: Optional[str] = None) -> dict:
        """Pull papers & public notices from existing Google Apps Script API into Excel."""
        if not settings.APPS_SCRIPT_URL:
            raise ValueError("APPS_SCRIPT_URL is not configured")

        async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
            papers_resp = await client.post(
                settings.APPS_SCRIPT_URL,
                json={"action": "getPapers", **({"token": admin_token} if admin_token else {})},
                headers={"Content-Type": "text/plain;charset=utf-8"},
            )
            papers_json = papers_resp.json()
            if papers_json.get("error"):
                raise ValueError(f"Apps Script error: {papers_json['error']}")

            notices_resp = await client.post(
                settings.APPS_SCRIPT_URL,
                json={"action": "getPublicNotices"},
                headers={"Content-Type": "text/plain;charset=utf-8"},
            )
            notices_json = notices_resp.json()

        papers = papers_json.get("papers", [])
        notices = notices_json.get("notices", [])

        with self._lock:
            wb = self._open()
            try:
                # Replace paper sheets cleanly from synced source
                for p_type, sheet_name in TYPE_TO_SHEET.items():
                    if sheet_name in wb.sheetnames:
                        del wb[sheet_name]
                    ws = wb.create_sheet(title=sheet_name)
                    ws.append(SHEET_HEADERS[sheet_name])

                for p in papers:
                    p_type = normalize_type(p.get("type") or p.get("category"))
                    ws = wb[TYPE_TO_SHEET[p_type]]
                    courses = _parse_courses(p.get("course", []))
                    ws.append(
                        [
                            str(p.get("title", "")).strip(),
                            str(p.get("university", "MPKV")).strip(),
                            str(p.get("year", "")).strip(),
                            ", ".join(courses),
                            _format_course_names(courses),
                            str(p.get("semester", "")).strip(),
                            str(p.get("pdf_url", "")).strip(),
                        ]
                    )

                if notices:
                    if "notice" in wb.sheetnames:
                        del wb["notice"]
                    n_ws = wb.create_sheet(title="notice")
                    n_ws.append(SHEET_HEADERS["notice"])
                    for n in notices:
                        n_ws.append(
                            [
                                str(n.get("id") or f"N-{uuid.uuid4().hex[:8]}"),
                                str(n.get("title", "")),
                                str(n.get("message", "")),
                                str(n.get("posted_by", "admin")),
                                str(n.get("posted_at", _now_iso())),
                                "TRUE" if _parse_bool(n.get("active", True)) else "FALSE",
                                str(n.get("priority", "normal")),
                            ]
                        )

                self._save_workbook_atomic(wb)
            finally:
                wb.close()
            self.invalidate_cache()

        return {"synced_papers": len(papers), "synced_notices": len(notices)}


db = ExcelDatabase(settings.EXCEL_DB_PATH)
