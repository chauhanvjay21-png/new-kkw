# KKW Staff Portal v2.0 — Architecture, Integration & Deployment Guide

## 1. Architecture Overview

| Layer | Technology | Purpose |
|---|---|---|
| **Primary Frontend** | **React 18 + Vite** (`frontend/`) | Fast SPA, code-split Dashboard (Chart.js), CAPTCHA login, Forgot Username/Password OTP modal, responsive mobile drawer |
| **Alternative Frontend** | **Angular 18+ Standalone** (`angular-reference/`) | Reference `AuthService` + `LoginComponent` if your team standardizes on Angular instead of React *(pick one frontend for production)* |
| **Backend API** | **Python FastAPI + Uvicorn/Gunicorn** (`backend/`) | Async REST API, GZip compression, TTL in-memory cache (<5ms reads), JWT auth, RBAC, rate limiting, cryptographic SVG CAPTCHA, Email OTP |
| **Database** | **Excel (`.xlsx`) via `openpyxl`** (`backend/data/kkw_database.xlsx`) | Directly reads/writes your 7-sheet workbook (`Papers`, `Mid Term`, `Supplementary`, `Users`, `sessions`, `notice`) with atomic file saves |
| **Legacy / Cloud Bridge** | **Google Apps Script Add-on** (`apps_script_addon/Code.gs`) | Optional sync endpoint (`POST /api/sync/apps-script`) & GAS OTP functions if you still mirror data in Google Sheets |

---

## 2. Local Development Setup

### Step 1 — Place Your Existing Excel Database
1. Export your Google Sheet as `.xlsx` (or copy your existing Excel file).
2. Save it to:
   `backend/data/kkw_database.xlsx`
   *(If you skip this, the backend auto-creates `kkw_database.xlsx` with the exact sheet headers and a default admin `admin.kkw` / `Admin@123`.)*
3. Existing **64-character SHA-256 `password_hash`** values in your `Users` sheet work immediately on first login — the backend verifies them and automatically upgrades them to salted **PBKDF2-HMAC-SHA256**!

### Step 2 — Configure & Run Python FastAPI Backend
```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```
Edit `backend/.env`:
- Generate strong secrets for `JWT_SECRET`, `CAPTCHA_SECRET`, `OTP_SECRET`:
  ```powershell
  python -c "import secrets; print(secrets.token_hex(32))"
  ```
- Configure **SMTP** for real OTP emails (e.g., Gmail with 2FA + App Password):
  ```env
  SMTP_HOST=smtp.gmail.com
  SMTP_PORT=587
  SMTP_USER=your-portal-email@gmail.com
  SMTP_PASSWORD=your-16-char-app-password
  SMTP_FROM_NAME=KKW Staff Portal
  SMTP_FROM_EMAIL=your-portal-email@gmail.com
  ```
  *(In `APP_ENV=development`, if `SMTP_USER` is blank, the backend prints the OTP to the terminal and returns `dev_otp` in the JSON response so you can test locally right away.)*

Start the API:
```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
API docs are available at `http://127.0.0.1:8000/api/docs` (in development mode).

### Step 3 — Run React Frontend
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` automatically to `http://127.0.0.1:8000`.

---

## 3. Google Apps Script Integration & Add-on

You currently use Google Apps Script (`https://script.google.com/macros/s/.../exec`). You have **two ways** to integrate:

1. **Recommended (Python Primary + One-Click Sync from Apps Script)**:
   - Keep `STORAGE_MODE=excel` in `backend/.env` so all logins, papers, charts, and OTPs run in **<10ms** on Python instead of Google Apps Script's 1.5–3s cold start.
   - Set `APPS_SCRIPT_URL=<your-exec-url>` in `backend/.env`.
   - An `admin` can call `POST /api/sync/apps-script` (via Swagger `/api/docs` or curl) anytime to pull fresh rows from your existing Google Sheet into `kkw_database.xlsx`.
2. **Add-on Directly Inside Apps Script (`apps_script_addon/Code.gs`)**:
   - Paste `apps_script_addon/Code.gs` into your Apps Script project and route `forgotUsername`, `verifyUsernameOtp`, `forgotPassword`, and `resetPassword` inside your existing `doPost(e)` `switch (action)` block via `handleAddonAction(action, body, ss)`.
   - Uses `MailApp.sendEmail()` and `CacheService.getScriptCache()` (10-minute OTP TTL).

---

## 4. Production Deployment Guide

### Option A — Cloud PaaS (Simplest: Render / Railway + Vercel / Cloudflare Pages)

#### 1. Deploy Python Backend (Render / Railway)
- Create a new Web Service pointing to `backend/`.
- **Build Command**: `pip install -r requirements.txt`
- **Start Command**: `gunicorn app.main:app -k uvicorn.workers.UvicornWorker --workers 2 --bind 0.0.0.0:$PORT`
  *(Important: If using local `kkw_database.xlsx`, attach a **Persistent Disk** mounted at `/app/data` and set `EXCEL_DB_PATH=/app/data/kkw_database.xlsx`, and keep `--workers 1` so in-memory cache + OTP store are shared across all requests — or move OTP/cache to Redis if scaling to multiple workers.)*
- Set Environment Variables in dashboard:
  - `APP_ENV=production`
  - `CORS_ORIGINS=https://staff.yourdomain.com`
  - `JWT_SECRET`, `CAPTCHA_SECRET`, `OTP_SECRET`
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`

#### 2. Deploy React Frontend (Vercel / Netlify / Cloudflare Pages)
- Root directory: `frontend/`
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_BASE=https://api.yourdomain.com`

### Option B — Single College VPS (Ubuntu + Nginx + Systemd + HTTPS)
1. Build frontend: `cd frontend && VITE_API_BASE= npm run build` (same-origin `/api` avoids CORS completely!).
2. Run FastAPI behind systemd on `127.0.0.1:8000` (`--workers 1` for single-file Excel lock + shared OTP/cache).
3. Configure Nginx:
   - Serve `frontend/dist` at `/` with `try_files $uri /index.html;` and `gzip on;` + long cache headers for `/assets/`.
   - Proxy `/api/` to `http://127.0.0.1:8000/api/`.
4. Enable free SSL via Certbot (`sudo certbot --nginx -d staff.kkwagh.edu.in`).

---

## 5. Security Checklist Before Go-Live
- [ ] Replace default `JWT_SECRET`, `CAPTCHA_SECRET`, `OTP_SECRET` in `.env`.
- [ ] Change or disable the seeded `admin.kkw` password (`Admin@123`) immediately after importing your real `kkw_database.xlsx`.
- [ ] Configure real SMTP credentials (`SMTP_USER`, `SMTP_PASSWORD`) and set `APP_ENV=production` so `dev_otp` is never exposed.
- [ ] Restrict `CORS_ORIGINS` strictly to your deployed frontend domain(s).
- [ ] Serve everything over **HTTPS** (`https://`) so JWT tokens, passwords, and OTPs are encrypted in transit.
- [ ] Schedule daily automated backups of `kkw_database.xlsx` (cron / Google Drive sync).
