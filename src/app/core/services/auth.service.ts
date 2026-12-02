import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import {BehaviorSubject, tap, Observable } from 'rxjs';

import { API_BASE_URL } from '@core/config/api.config';
import type {
  AuthUser,
  ChangePasswordRequest,
  CurrentUserResponse,
  LoginRequest,
  LogoutResponse,
  MessageResponse,
  RegisterRequest,
  RegisterResponse,
  UpdateProfileRequest,
  UpdateProfileResponse,
} from '../models/auth.models';

@Injectable({
  providedIn: 'root',
})

export class AuthService {
  private apiUrl = `${API_BASE_URL}/api/auth`;
  private readonly currentUserSubject =new BehaviorSubject<AuthUser | null>(null);

  readonly currentUser$ = this.currentUserSubject.asObservable();

  constructor(private http: HttpClient) {}

  // El backend deja la sesión iniciada al registrarse (la cookie la envía credentialsInterceptor)
  register(data: RegisterRequest): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(
      `${this.apiUrl}/register`,
      data
    ).pipe(
      tap((response) => this.currentUserSubject.next(response.user))
    );
  }

  login(data: LoginRequest): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(
      `${this.apiUrl}/login`,
      data,
      { withCredentials: true }
    ).pipe(
        tap((response) => this.currentUserSubject.next(response.user))
    );
  }

  getCurrentUser(): Observable<CurrentUserResponse> {
    return this.http.get<CurrentUserResponse>(
      `${this.apiUrl}/me`,
      { withCredentials: true }
    ).pipe(
        tap((response) => this.currentUserSubject.next(response.user)))
    ;
  }

  logout(): Observable<LogoutResponse> {
    return this.http.post<LogoutResponse>(
      `${this.apiUrl}/logout`,
      {},
      { withCredentials: true }
    ).pipe(
      tap(() => this.currentUserSubject.next(null)))
    ;
  }

  updateCurrentUser(data: UpdateProfileRequest): Observable<UpdateProfileResponse> {
  return this.http.put<UpdateProfileResponse>(
      `${this.apiUrl}/me`,
      data,
      { withCredentials: true }
    )
    .pipe(
      tap((response) => this.currentUserSubject.next(response.user))
    );
  }

  // Con sesión iniciada. Contraseña actual incorrecta: 400 con code WRONG_CURRENT_PASSWORD (no 401:
  // la sesión es válida). En el éxito llega una cookie nueva: el usuario sigue con la sesión abierta
  changePassword(data: ChangePasswordRequest): Observable<MessageResponse> {
    return this.http.put<MessageResponse>(`${this.apiUrl}/me/password`, data, { withCredentials: true });
  }

  // Siempre responde lo mismo, exista o no la cuenta
  forgotPassword(email: string): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(`${this.apiUrl}/forgot-password`, { email });
  }

  // Solo comprueba el enlace (200 si vale, 400 si no); no gasta el token
  validateResetToken(token: string): Observable<{ valid: true }> {
    return this.http.get<{ valid: true }>(`${this.apiUrl}/reset-password/validate`, {
      params: new HttpParams().set('token', token),
    });
  }

  // No inicia sesión: el backend invalida las sesiones anteriores y el usuario entra con la nueva
  resetPassword(token: string, password: string): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(`${this.apiUrl}/reset-password`, { token, password });
  }

  hasSession(): boolean {
    return this.currentUserSubject.value !== null;
  }

  clearSession(): void {
    this.currentUserSubject.next(null);
  }
}
