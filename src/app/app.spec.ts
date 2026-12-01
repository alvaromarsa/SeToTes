import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { API_BASE_URL } from '@core/config/api.config';
import { App } from './app';

// Componente raíz: aviso general, navbar, la página (router-outlet) dentro de <main> y pie.
// Sin red: las peticiones de la navbar y los ajustes las recoge HttpTestingController
describe('App', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  it('monta la estructura de la tienda: navbar, <main> con la página y pie', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('app-navbar img')?.getAttribute('alt')).toBe('SeToTes, ir a la página de inicio');
    expect(compiled.querySelector('main router-outlet')).not.toBeNull();
    expect(compiled.querySelector('app-footer')).not.toBeNull();
  });

  it('muestra el aviso general que llega de los ajustes públicos', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    httpMock
      .expectOne(`${API_BASE_URL}/api/settings/public`)
      .flush({ announcementText: 'Envío gratis este fin de semana', shippingTimeText: '' });
    await fixture.whenStable();

    const bar = (fixture.nativeElement as HTMLElement).querySelector('app-announcement-bar [role="status"]');
    expect(bar?.textContent?.trim()).toBe('Envío gratis este fin de semana');
  });
});
