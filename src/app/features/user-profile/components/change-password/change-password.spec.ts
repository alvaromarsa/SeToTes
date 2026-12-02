import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '@core/config/api.config';
import { ChangePassword } from './change-password';

const URL = `${API_BASE_URL}/api/auth/me/password`;

// «Cambiar contraseña» del perfil. Sin red: las respuestas las da HttpTestingController
describe('ChangePassword', () => {
  let fixture: ComponentFixture<ChangePassword>;
  let httpMock: HttpTestingController;
  let host: HTMLElement;

  const input = (id: string) => host.querySelector<HTMLInputElement>(`#${id}`)!;
  const submitButton = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const status = () => host.querySelector('[role="status"]')!.textContent!.trim();

  function type(id: string, value: string): void {
    const element = input(id);
    element.value = value;
    element.dispatchEvent(new Event('input'));
    element.dispatchEvent(new Event('blur'));
  }

  async function fillAndSubmit(current: string, next: string, confirm = next): Promise<void> {
    type('current-password', current);
    type('new-password', next);
    type('confirm-password', confirm);
    submitButton().click();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChangePassword],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChangePassword);
    host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => httpMock.verify());

  it('tiene los tres campos con su etiqueta y el autocomplete correcto', () => {
    expect(host.querySelector('h2')?.textContent).toContain('Cambiar contraseña');

    const fields = ['current-password', 'new-password', 'confirm-password'].map((id) => ({
      label: host.querySelector(`label[for="${id}"]`)?.textContent?.trim(),
      type: input(id).type,
      autocomplete: input(id).getAttribute('autocomplete'),
    }));

    expect(fields).toEqual([
      { label: 'Contraseña actual', type: 'password', autocomplete: 'current-password' },
      { label: 'Nueva contraseña', type: 'password', autocomplete: 'new-password' },
      { label: 'Repite la nueva contraseña', type: 'password', autocomplete: 'new-password' },
    ]);
    expect(host.querySelector('[role="status"]')).not.toBeNull();
  });

  it('envía { currentPassword, newPassword } y desactiva el botón mientras tanto', async () => {
    await fillAndSubmit('actual-segura-1', 'nueva-segura-1');

    const request = httpMock.expectOne(URL);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ currentPassword: 'actual-segura-1', newPassword: 'nueva-segura-1' });
    expect(submitButton().disabled).toBe(true);
    expect(submitButton().textContent).toContain('Cambiando…');

    request.flush({ message: 'Contraseña cambiada. Hemos cerrado tus demás sesiones.' });
    await fixture.whenStable();
    expect(submitButton().disabled).toBe(false);
  });

  it('con la confirmación distinta no envía nada y marca el campo', async () => {
    await fillAndSubmit('actual-segura-1', 'nueva-segura-1', 'otra-distinta-1');

    httpMock.expectNone(URL);
    const confirm = input('confirm-password');
    expect(confirm.getAttribute('aria-invalid')).toBe('true');
    expect(host.querySelector(`#${confirm.getAttribute('aria-describedby')}`)?.textContent).toContain('Las contraseñas no coinciden');
  });

  it('con la nueva demasiado corta no envía nada y enlaza el error con aria-describedby', async () => {
    await fillAndSubmit('actual-segura-1', 'corta');

    httpMock.expectNone(URL);
    const next = input('new-password');
    expect(next.getAttribute('aria-invalid')).toBe('true');
    expect(next.getAttribute('aria-describedby')).toBe('new-password-help new-password-error');
    expect(host.querySelector('#new-password-error')?.textContent).toContain('Mínimo de 8 caracteres');
    expect(document.activeElement).toBe(next);
  });

  it('400 WRONG_CURRENT_PASSWORD: error bajo «Contraseña actual», con el foco en ese campo; al escribir, desaparece', async () => {
    await fillAndSubmit('no-es-esta', 'nueva-segura-1');

    httpMock.expectOne(URL).flush(
      { code: 'WRONG_CURRENT_PASSWORD', message: 'La contraseña actual no es correcta' },
      { status: 400, statusText: 'Bad Request' },
    );
    await fixture.whenStable();

    const current = input('current-password');
    expect(current.getAttribute('aria-invalid')).toBe('true');
    expect(current.getAttribute('aria-describedby')).toBe('current-password-error');
    expect(host.querySelector('#current-password-error')?.textContent?.trim()).toBe('La contraseña actual no es correcta');
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(document.activeElement).toBe(current);

    type('current-password', 'otra');
    await fixture.whenStable();
    expect(current.getAttribute('aria-invalid')).toBeNull();
    expect(host.querySelector('#current-password-error')).toBeNull();
  });

  it('otro error (429): el mensaje del servidor junto al botón, con role="alert" y el foco en el botón', async () => {
    await fillAndSubmit('actual-segura-1', 'nueva-segura-1');

    httpMock.expectOne(URL).flush(
      { message: 'Has hecho demasiados intentos. Espera 15 minutos y vuelve a probar.' },
      { status: 429, statusText: 'Too Many Requests' },
    );
    await fixture.whenStable();

    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Has hecho demasiados intentos');
    expect(input('current-password').getAttribute('aria-invalid')).toBeNull();
    expect(document.activeElement).toBe(submitButton());
  });

  it('éxito: el mensaje en role="status" y el formulario vacío y sin errores', async () => {
    await fillAndSubmit('actual-segura-1', 'nueva-segura-1');

    httpMock.expectOne(URL).flush({ message: 'Contraseña cambiada. Hemos cerrado tus demás sesiones.' });
    await fixture.whenStable();

    expect(status()).toBe('Contraseña cambiada. Hemos cerrado tus demás sesiones.');
    expect(['current-password', 'new-password', 'confirm-password'].map((id) => input(id).value)).toEqual(['', '', '']);
    expect(host.querySelectorAll('[aria-invalid="true"]').length).toBe(0);
    expect(host.querySelector('.field__error')).toBeNull();
  });
});
