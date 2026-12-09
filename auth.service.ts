import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, tap } from 'rxjs';

export interface CaptchaResponse {
  captcha_id: string;
  image: string;
  expires_in: number;
}

export interface AuthUser {
  token: string;
  user_id: string;
  role: string;
  college_code: string;
  full_name: string;
  email?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private readonly apiBase = 'http://127.0.0.1:8000';
  private readonly storageKey = 'kkw_ng_session';

  getSession(): AuthUser | null {
    try {
      const raw = sessionStorage.getItem(this.storageKey);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }

  private authHeaders(): HttpHeaders {
    const token = this.getSession()?.token;
    return token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
  }

  getCaptcha(): Observable<CaptchaResponse> {
    return this.http.get<CaptchaResponse>(`${this.apiBase}/api/auth/captcha`);
  }

  login(payload: {
    user_id: string;
    password: string;
    captcha_id: string;
    captcha_answer: string;
  }): Observable<AuthUser> {
    return this.http.post<AuthUser>(`${this.apiBase}/api/auth/login`, payload).pipe(
      tap((user) => sessionStorage.setItem(this.storageKey, JSON.stringify(user)))
    );
  }

  logout(): void {
    const headers = this.authHeaders();
    this.http.post(`${this.apiBase}/api/auth/logout`, {}, { headers }).subscribe({ error: () => {} });
    sessionStorage.removeItem(this.storageKey);
  }

  forgotUsername(payload: { email: string; captcha_id: string; captcha_answer: string }): Observable<any> {
    return this.http.post(`${this.apiBase}/api/auth/forgot-username`, payload);
  }

  verifyUsernameOtp(payload: { challenge_id: string; otp: string }): Observable<any> {
    return this.http.post(`${this.apiBase}/api/auth/verify-username-otp`, payload);
  }

  forgotPassword(payload: { identifier: string; captcha_id: string; captcha_answer: string }): Observable<any> {
    return this.http.post(`${this.apiBase}/api/auth/forgot-password`, payload);
  }

  resetPassword(payload: { challenge_id: string; otp: string; new_password: string }): Observable<any> {
    return this.http.post(`${this.apiBase}/api/auth/reset-password`, payload);
  }

  getPapers(): Observable<{ papers: any[] }> {
    return this.http.get<{ papers: any[] }>(`${this.apiBase}/api/papers`, {
      headers: this.authHeaders(),
    });
  }
}
