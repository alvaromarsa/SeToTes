import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

// Longitud de contraseña: mismos límites que backend/config/constants.js (PASSWORD_MIN_LENGTH /
// PASSWORD_MAX_LENGTH), que es quien manda. Los usan el registro, el restablecimiento y el
// cambio de contraseña del perfil
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// Validador de grupo: los campos password y confirmPassword deben coincidir.
// Lo usan el registro y el restablecimiento de contraseña. Error: passwordMismatch (ver FormUtils).
export const passwordsMatchValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const password = control.get('password')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  return password === confirmPassword ? null : { passwordMismatch: true };
};
