import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { API_BASE_URL } from '@core/config/api.config';
import type { AdminProduct } from '@core/models/admin-product.models';
import type { Category } from '@core/models/category.models';
import { ProductManagement } from './product-management';

const CATEGORIES: Category[] = [{ id: 1, slug: 'bolsas', name: 'Bolsas', position: 1, parentId: null, previousSlugs: [] }];

const PRODUCTS: AdminProduct[] = [
  {
    id: 7,
    name: 'Tote roja',
    price: 20,
    stock: 3,
    color: 'Rojo',
    category: 'bolsas',
    allowsFabric: false,
    images: [],
    mainImage: null,
    description: null,
    isVisible: true,
    imagesCount: 0,
  },
];

// Gestionar productos: pide las categorías y los productos de administración al abrirse.
// Las respuestas las da HttpTestingController (sin backend ni red)
describe('ProductManagement', () => {
  let fixture: ComponentFixture<ProductManagement>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProductManagement],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProductManagement);
    await fixture.whenStable();
  });

  it('muestra «Cargando productos…» y después la lista que devuelve la API', async () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Gestionar productos');
    expect(compiled.textContent).toContain('Cargando productos…');

    httpMock.expectOne(`${API_BASE_URL}/api/categories`).flush(CATEGORIES);
    httpMock.expectOne(`${API_BASE_URL}/api/admin/products`).flush(PRODUCTS);
    await fixture.whenStable();

    expect(compiled.textContent).not.toContain('Cargando productos…');
    const names = Array.from(compiled.querySelectorAll('.product-catalog__list h3')).map((h3) => h3.textContent?.trim());
    expect(names).toEqual(['Tote roja']);
  });
});
