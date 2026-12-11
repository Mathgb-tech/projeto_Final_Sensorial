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

export function protegerRecarga(evento: BeforeUnloadEvent, alterado: boolean): void {
  if (!alterado) return;
  evento.preventDefault();
  evento.returnValue = '';
}
