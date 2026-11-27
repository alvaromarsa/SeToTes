import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, map, Observable, Subject, switchMap, tap } from 'rxjs';

import { API_BASE_URL } from '@core/config/api.config';
import type { AddToCartResponse, CartResponse } from '../models/cart.models';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${API_BASE_URL}/api/cart`;
  private readonly authService = inject(AuthService);

  private readonly cartSubject = new BehaviorSubject<CartResponse>({
    items: [],
    total: 0,
    shippingCost: 0,
  });

  readonly cart$ = this.cartSubject.asObservable();
  readonly itemCount$ = this.cart$.pipe(
    map((cart) => cart.items.reduce((sum, item) => sum + item.quantity, 0)),
  );
  readonly hasUnavailableItems$ = this.cart$.pipe(
    map((cart) => cart.items.some((item) => !item.isAvailable)),
  );
  // Alguna línea tiene un problema de tela (desactivada, ya no se ofrece o ahora es obligatoria)
  readonly hasFabricIssues$ = this.cart$.pipe(
    map((cart) => cart.items.some((item) => item.fabricIssue !== null)),
  );

  // Petición de abrir el panel del carrito desde otra pantalla (p. ej. el checkout, para revisar
  // las líneas con problemas): el panel vive en la navbar y se suscribe aquí
  private readonly openRequests = new Subject<void>();
  readonly openRequests$ = this.openRequests.asObservable();

  requestOpen(): void {
    this.openRequests.next();
  }

  constructor() {
    this.authService.currentUser$.subscribe((user) => {
      if (user) {
        this.loadCart().subscribe({
          error: (error) => console.error('No se pudo cargar el carrito', error),
        });
      } else {
        this.clearLocalCart();
      }
    });
  }

  loadCart(): Observable<CartResponse> {
    return this.http
      .get<CartResponse>(this.apiUrl, { withCredentials: true })
      .pipe(tap((cart) => this.cartSubject.next(cart)));
  }

  // fabricId: obligatorio si el producto ofrece telas (y hay alguna activa); si no, se omite. La
  // misma línea (producto + tela) suma la cantidad
  addItem(productId: number, quantity = 1, fabricId: number | null = null): Observable<CartResponse> {
    return this.http
      .post<AddToCartResponse>(
        `${this.apiUrl}/items`,
        { productId, quantity, ...(fabricId !== null ? { fabricId } : {}) },
        { withCredentials: true },
      )
      .pipe(switchMap(() => this.loadCart()));
  }

  // Por LÍNEA (lineId), no por producto: el mismo producto puede estar en varias telas
  updateQuantity(lineId: number, quantity: number): Observable<CartResponse> {
    return this.http
      .patch<AddToCartResponse>(
        `${this.apiUrl}/lines/${lineId}`,
        { quantity },
        { withCredentials: true },
      )
      .pipe(switchMap(() => this.loadCart()));
  }

  removeItem(lineId: number): Observable<CartResponse> {
    return this.http
      .delete<void>(`${this.apiUrl}/lines/${lineId}`, {
        withCredentials: true,
      })
      .pipe(switchMap(() => this.loadCart()));
  }

  clearLocalCart(): void {
    this.cartSubject.next({ items: [], total: 0, shippingCost: 0 });
  }
}
