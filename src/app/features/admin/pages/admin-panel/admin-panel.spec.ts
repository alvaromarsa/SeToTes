import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AdminPanel } from './admin-panel';

// Portada del panel de administración: una tarjeta-enlace por sección. No hace peticiones;
// solo necesita el router por los routerLink
describe('AdminPanel', () => {
  let fixture: ComponentFixture<AdminPanel>;
  let compiled: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminPanel],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminPanel);
    await fixture.whenStable();
    compiled = fixture.nativeElement as HTMLElement;
  });

  it('muestra el título y una tarjeta por sección, cada una con su enlace', () => {
    expect(compiled.querySelector('h1')?.textContent).toContain('Panel de administración');

    const links = Array.from(compiled.querySelectorAll<HTMLAnchorElement>('a.admin-card')).map((card) => ({
      title: card.querySelector('h2')?.textContent?.trim(),
      href: card.getAttribute('href'),
    }));

    expect(links).toEqual([
      { title: 'Gestionar productos', href: '/adminpanel/products' },
      { title: 'Gestionar pedidos', href: '/adminpanel/orders' },
      { title: 'Gestionar usuarios', href: '/adminpanel/users' },
      { title: 'Ajustes de la tienda', href: '/adminpanel/settings' },
      { title: 'Categorías', href: '/adminpanel/categories' },
      { title: 'Telas', href: '/adminpanel/fabrics' },
    ]);
  });
});
