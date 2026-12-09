# Angular 18+ Reference Module (Optional Alternative to React)

You should choose **one** frontend framework for production — either **React (`frontend/`)** or **Angular**.
If your team prefers **Angular**, drop these standalone TypeScript files into a new Angular workspace (`ng new kkw-portal --standalone`) and point `environment.apiBase` to your Python FastAPI server (`http://127.0.0.1:8000` in dev or your deployed FastAPI URL in prod).

Files included:
- `auth.service.ts` — HttpClient service for CAPTCHA, Login, Logout, Forgot Username OTP, Forgot Password OTP, and Papers/Notices APIs.
- `login.component.ts` — Standalone Angular component implementing Login + SVG CAPTCHA + Forgot Username/Password OTP recovery.
