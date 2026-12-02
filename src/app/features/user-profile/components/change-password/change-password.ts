import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { AuthService } from '@core/services/auth.service';
import { getErrorMessage, isWrongCurrentPasswordError } from '@core/utils/http-error-message';
import { FormUtils } from '@shared/utils/form-utils';
import { focusAfterRender } from '@shared/utils/focus-after-render';
import { passwordsMatchValidator } from '@shared/utils/password-validators';

// Mismos límites que backend/config/constants.js (PASSWORD_MIN_LENGTH / PASSWORD_MAX_LENGTH)
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;

// «Cambiar contraseña» dentro del perfil (PUT /api/auth/me/password). El backend cierra las demás
// sesiones y deja esta abierta con una cookie nueva: aquí no hay que tocar la sesión local.
// Los campos nueva/repetida se llaman password y confirmPassword por passwordsMatchValidator
@Component({
  selector: 'app-change-password',
  imports: [ReactiveFormsModule],
  templateUrl: './change-password.html',
  styleUrl: './change-password.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChangePassword {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly injector = inject(Injector);

  private readonly currentPasswordInput = viewChild.required<ElementRef<HTMLInputElement>>('currentPasswordInput');
  private readonly newPasswordInput = viewChild.required<ElementRef<HTMLInputElement>>('newPasswordInput');
  private readonly confirmPasswordInput = viewChild.required<ElementRef<HTMLInputElement>>('confirmPasswordInput');
  private readonly submitButton = viewChild.required<ElementRef<HTMLButtonElement>>('submitButton');

  readonly formUtils = FormUtils;
  readonly minLength = PASSWORD_MIN_LENGTH;

  readonly passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required, Validators.maxLength(PASSWORD_MAX_LENGTH)]],
      password: ['', [Validators.required, Validators.minLength(PASSWORD_MIN_LENGTH), Validators.maxLength(PASSWORD_MAX_LENGTH)]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordsMatchValidator },
  );

  readonly isSubmitting = signal(false);
  // «La contraseña actual no es correcta» (400 WRONG_CURRENT_PASSWORD): va bajo ese campo
  readonly currentPasswordServerError = signal('');
  // Cualquier otro error (400 de la nueva, 409, 429, 5xx, sin conexión): junto al botón
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  // Error visible de cada campo (del formulario o del servidor); '' si no hay
  currentPasswordError(): string {
    return this.currentPasswordServerError() || this.fieldError('currentPassword');
  }

  newPasswordError(): string {
    return this.fieldError('password');
  }

  confirmPasswordError(): string {
    return this.fieldError('confirmPassword')
      || (this.formUtils.isFormError(this.passwordForm, 'passwordMismatch') && this.passwordForm.controls.confirmPassword.touched
        ? this.formUtils.getFormError(this.passwordForm, 'passwordMismatch') ?? ''
        : '');
  }

  // El error del servidor deja de valer en cuanto se corrige el campo
  clearCurrentPasswordServerError(): void {
    this.currentPasswordServerError.set('');
  }

  onSubmit(): void {
    if (this.isSubmitting()) {
      return;
    }

    this.successMessage.set('');
    this.errorMessage.set('');
    this.currentPasswordServerError.set('');

    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      focusAfterRender(this.injector, () => this.firstInvalidInput());
      return;
    }

    const { currentPassword, password } = this.passwordForm.getRawValue();
    this.isSubmitting.set(true);

    this.authService.changePassword({ currentPassword, newPassword: password }).subscribe({
      next: (response) => {
        this.isSubmitting.set(false);
        this.passwordForm.reset();
        this.successMessage.set(response.message);
      },
      error: (error: unknown) => {
        this.isSubmitting.set(false);

        // Sesión caducada: el interceptor ya limpia la sesión y lleva al login
        if (error instanceof HttpErrorResponse && error.status === 401) {
          return;
        }

        if (isWrongCurrentPasswordError(error)) {
          this.currentPasswordServerError.set(getErrorMessage(error, 'La contraseña actual no es correcta'));
          focusAfterRender(this.injector, () => this.currentPasswordInput().nativeElement);
          return;
        }

        console.error('No se pudo cambiar la contraseña:', error instanceof HttpErrorResponse ? error.status : error);
        this.errorMessage.set(getErrorMessage(error, 'No se pudo cambiar la contraseña. Inténtalo de nuevo.'));
        focusAfterRender(this.injector, () => this.submitButton().nativeElement);
      },
    });
  }

  private fieldError(name: 'currentPassword' | 'password' | 'confirmPassword'): string {
    return this.formUtils.isValidField(this.passwordForm, name)
      ? this.formUtils.getFieldError(this.passwordForm, name) ?? ''
      : '';
  }

  private firstInvalidInput(): HTMLInputElement {
    if (this.currentPasswordError()) return this.currentPasswordInput().nativeElement;
    if (this.newPasswordError()) return this.newPasswordInput().nativeElement;
    return this.confirmPasswordInput().nativeElement;
  }
}
