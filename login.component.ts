import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService, CaptchaResponse } from './auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="login-card">
      <h1>KKW Staff Portal (Angular)</h1>

      <div class="alert-error" *ngIf="error()">{{ error() }}</div>
      <div class="alert-success" *ngIf="success()">{{ success() }}</div>

      <!-- Standard Login Form -->
      <form *ngIf="mode() === 'login'" (ngSubmit)="onLogin()">
        <label>User ID</label>
        <input name="userId" [(ngModel)]="userId" required />

        <label>Password</label>
        <input type="password" name="password" [(ngModel)]="password" required />

        <label>Security CAPTCHA</label>
        <div class="captcha-row">
          <img *ngIf="captcha()" [src]="captcha()!.image" alt="CAPTCHA" />
          <button type="button" (click)="loadCaptcha()">Refresh</button>
        </div>
        <input name="captchaAnswer" [(ngModel)]="captchaAnswer" required placeholder="Enter code" />

        <div class="links">
          <button type="button" (click)="switchMode('forgot-username')">Forgot User ID?</button>
          <button type="button" (click)="switchMode('forgot-password')">Forgot Password?</button>
        </div>

        <button type="submit" [disabled]="loading()">Sign In</button>
      </form>

      <!-- Forgot Username / Password OTP Flow -->
      <form *ngIf="mode() !== 'login'" (ngSubmit)="onRecoverySubmit()">
        <h3>{{ mode() === 'forgot-username' ? 'Recover User ID' : 'Reset Password' }}</h3>

        <ng-container *ngIf="!challengeId()">
          <label>{{ mode() === 'forgot-username' ? 'Registered Email' : 'User ID or Email' }}</label>
          <input name="identifier" [(ngModel)]="identifier" required />

          <div class="captcha-row">
            <img *ngIf="captcha()" [src]="captcha()!.image" alt="CAPTCHA" />
            <button type="button" (click)="loadCaptcha()">Refresh</button>
          </div>
          <input name="captchaAnswer" [(ngModel)]="captchaAnswer" required placeholder="Enter CAPTCHA" />
        </ng-container>

        <ng-container *ngIf="challengeId()">
          <label>6-Digit OTP (sent to registered email)</label>
          <input name="otp" [(ngModel)]="otp" required maxlength="6" />

          <ng-container *ngIf="mode() === 'forgot-password'">
            <label>New Password (min 8 chars)</label>
            <input type="password" name="newPassword" [(ngModel)]="newPassword" required minlength="8" />
          </ng-container>
        </ng-container>

        <button type="submit" [disabled]="loading()">
          {{ challengeId() ? 'Verify OTP' : 'Send OTP' }}
        </button>
        <button type="button" (click)="switchMode('login')">Back to Sign In</button>
      </form>
    </div>
  `,
})
export class LoginComponent implements OnInit {
  private auth = inject(AuthService);

  mode = signal<'login' | 'forgot-username' | 'forgot-password'>('login');
  captcha = signal<CaptchaResponse | null>(null);
  challengeId = signal<string>('');
  loading = signal(false);
  error = signal('');
  success = signal('');

  userId = '';
  password = '';
  captchaAnswer = '';
  identifier = '';
  otp = '';
  newPassword = '';

  ngOnInit(): void {
    this.loadCaptcha();
  }

  loadCaptcha(): void {
    this.auth.getCaptcha().subscribe({
      next: (res) => {
        this.captcha.set(res);
        this.captchaAnswer = '';
      },
    });
  }

  switchMode(next: 'login' | 'forgot-username' | 'forgot-password'): void {
    this.mode.set(next);
    this.challengeId.set('');
    this.error.set('');
    this.success.set('');
    this.loadCaptcha();
  }

  onLogin(): void {
    const cap = this.captcha();
    if (!cap) return;
    this.loading.set(true);
    this.error.set('');
    this.auth
      .login({
        user_id: this.userId.trim(),
        password: this.password,
        captcha_id: cap.captcha_id,
        captcha_answer: this.captchaAnswer.trim(),
      })
      .subscribe({
        next: (user) => {
          this.loading.set(false);
          this.success.set(`Signed in as ${user.full_name}`);
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(err?.error?.detail || 'Login failed');
          this.loadCaptcha();
        },
      });
  }

  onRecoverySubmit(): void {
    const cap = this.captcha();
    this.loading.set(true);
    this.error.set('');

    if (!this.challengeId()) {
      if (!cap) return;
      const obs =
        this.mode() === 'forgot-username'
          ? this.auth.forgotUsername({
              email: this.identifier.trim(),
              captcha_id: cap.captcha_id,
              captcha_answer: this.captchaAnswer.trim(),
            })
          : this.auth.forgotPassword({
              identifier: this.identifier.trim(),
              captcha_id: cap.captcha_id,
              captcha_answer: this.captchaAnswer.trim(),
            });

      obs.subscribe({
        next: (res) => {
          this.loading.set(false);
          this.challengeId.set(res.challenge_id);
          this.success.set(res.message);
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(err?.error?.detail || 'Failed to send OTP');
          this.loadCaptcha();
        },
      });
      return;
    }

    if (this.mode() === 'forgot-username') {
      this.auth.verifyUsernameOtp({ challenge_id: this.challengeId(), otp: this.otp.trim() }).subscribe({
        next: (res) => {
          this.loading.set(false);
          this.userId = res.user_id;
          this.success.set(`Your User ID: ${res.user_id}`);
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(err?.error?.detail || 'OTP verification failed');
        },
      });
    } else {
      this.auth
        .resetPassword({
          challenge_id: this.challengeId(),
          otp: this.otp.trim(),
          new_password: this.newPassword,
        })
        .subscribe({
          next: (res) => {
            this.loading.set(false);
            this.success.set(res.message);
            this.switchMode('login');
          },
          error: (err) => {
            this.loading.set(false);
            this.error.set(err?.error?.detail || 'Password reset failed');
          },
        });
    }
  }
}
