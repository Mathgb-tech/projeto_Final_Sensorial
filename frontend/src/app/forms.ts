import { AbstractControl, ValidationErrors } from '@angular/forms';

export function passwordBytes(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value;
  return value.includes('\0') || new TextEncoder().encode(value).length > 72
    ? { passwordBytes: true } : null;
}

export function focusFirstError(): void {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus();
  });
}
