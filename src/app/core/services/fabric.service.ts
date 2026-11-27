import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, retry, tap } from 'rxjs';

import { API_BASE_URL } from '@core/config/api.config';
import type { AdminFabric, Fabric, FabricChanges } from '../models/fabric.models';

export type FabricsStatus = 'idle' | 'loading' | 'loaded' | 'error';

// Reintento único si falla la primera carga (como las categorías)
const RETRY_DELAY_MS = 2000;

// Telas (migración 012). Lista PÚBLICA de las activas en una signal compartida (la tienda la usa en
// el detalle de producto; el admin, para avisar si no hay ninguna activa), cargada UNA vez con
// load(). Los métodos de administración devuelven la respuesta del servidor y mantienen al día la
// lista pública (una tela nueva, renombrada, desactivada o borrada se ve sin recargar).
@Injectable({ providedIn: 'root' })
export class FabricService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${API_BASE_URL}/api/fabrics`;
  private readonly adminApiUrl = `${API_BASE_URL}/api/admin/fabrics`;

  private readonly fabricsState = signal<Fabric[]>([]);
  private readonly statusState = signal<FabricsStatus>('idle');
  // Posición de cada tela activa, para mantener el orden al actualizar la lista pública
  private readonly positions = new Map<number, number>();

  readonly fabrics = this.fabricsState.asReadonly();
  readonly status = this.statusState.asReadonly();

  // Idempotente: solo la primera llamada hace la petición
  load(): void {
    if (this.statusState() !== 'idle') {
      return;
    }

    this.fetch();
  }

  // Volver a intentarlo tras un error de carga (botón «Reintentar» del selector de telas)
  retry(): void {
    if (this.statusState() === 'error') {
      this.fetch();
    }
  }

  private fetch(): void {
    this.statusState.set('loading');

    this.http
      .get<Fabric[]>(this.apiUrl)
      .pipe(retry({ count: 1, delay: RETRY_DELAY_MS }))
      .subscribe({
        next: (fabrics) => {
          fabrics.forEach((fabric, index) => this.positions.set(fabric.id, index));
          this.fabricsState.set(fabrics);
          this.statusState.set('loaded');
        },
        error: (error: unknown) => {
          console.error('No se pudieron cargar las telas', error);
          this.statusState.set('error');
        },
      });
  }

  // --- Administración (solo admin) ---

  // Todas, también las desactivadas, con cartCount. Al llegar, la lista pública se rehace con ella
  loadAdmin(): Observable<AdminFabric[]> {
    return this.http.get<AdminFabric[]>(this.adminApiUrl).pipe(tap((fabrics) => this.syncAll(fabrics)));
  }

  // multipart: nombre y foto (el servidor la valida y la convierte)
  create(name: string, photo: File): Observable<AdminFabric> {
    const body = new FormData();
    body.append('name', name);
    body.append('photo', photo);

    return this.http.post<AdminFabric>(this.adminApiUrl, body).pipe(tap((fabric) => this.syncOne(fabric)));
  }

  // Renombrar y/o activar o desactivar
  update(id: number, changes: FabricChanges): Observable<AdminFabric> {
    return this.http
      .patch<AdminFabric>(`${this.adminApiUrl}/${id}`, changes)
      .pipe(tap((fabric) => this.syncOne(fabric)));
  }

  changePhoto(id: number, photo: File): Observable<AdminFabric> {
    const body = new FormData();
    body.append('photo', photo);

    return this.http
      .put<AdminFabric>(`${this.adminApiUrl}/${id}/photo`, body)
      .pipe(tap((fabric) => this.syncOne(fabric)));
  }

  // ids: TODAS las telas en el orden nuevo (el servidor responde con la lista completa)
  reorder(ids: number[]): Observable<AdminFabric[]> {
    return this.http
      .put<AdminFabric[]>(`${this.adminApiUrl}/order`, { ids })
      .pipe(tap((fabrics) => this.syncAll(fabrics)));
  }

  // 409 si está en algún carrito (hay que desactivarla)
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.adminApiUrl}/${id}`).pipe(
      tap(() => {
        this.positions.delete(id);
        this.fabricsState.update((fabrics) => fabrics.filter((fabric) => fabric.id !== id));
      }),
    );
  }

  // La lista pública = las activas de la lista de admin, en su orden
  private syncAll(fabrics: AdminFabric[]): void {
    this.positions.clear();
    fabrics.forEach((fabric) => this.positions.set(fabric.id, fabric.position));
    this.fabricsState.set(fabrics.filter((fabric) => fabric.isActive).map(toPublicFabric));

    if (this.statusState() !== 'loaded') {
      this.statusState.set('loaded');
    }
  }

  // Una tela cambiada: entra (o se actualiza) si está activa y sale si no
  private syncOne(fabric: AdminFabric): void {
    this.positions.set(fabric.id, fabric.position);
    this.fabricsState.update((fabrics) => {
      const others = fabrics.filter((item) => item.id !== fabric.id);
      const next = fabric.isActive ? [...others, toPublicFabric(fabric)] : others;
      return next.sort((a, b) => (this.positions.get(a.id) ?? 0) - (this.positions.get(b.id) ?? 0) || a.id - b.id);
    });
  }
}

function toPublicFabric({ id, name, imageUrl }: AdminFabric): Fabric {
  return { id, name, imageUrl };
}
