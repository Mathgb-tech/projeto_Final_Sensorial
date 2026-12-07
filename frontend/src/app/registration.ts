import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService, profiles, requestError, sensitiveProfile, sensoryFields } from './auth';
import { AuthLayout } from './auth-layout';
import { focusFirstError, passwordBytes } from './forms';

@Component({
  imports: [AuthLayout, ReactiveFormsModule, RouterLink],
  templateUrl: './registration.html',
})
export class RegistrationPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  readonly steps = ['Dados pessoais', 'Identificação do perfil', 'Perfil sensorial'];
  readonly profiles = profiles;
  readonly sensoryFields = sensoryFields;
  readonly scale = ['Muito baixa', 'Baixa', 'Moderada', 'Alta', 'Muito alta'];
  readonly step = signal(0);
  readonly pending = signal(false);
  readonly error = signal('');
  readonly consentError = signal(false);

  readonly personal = this.fb.group({
    nome: ['', [Validators.required, Validators.maxLength(150), Validators.pattern(/\S/)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    senha: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72), passwordBytes]],
    confirmation: ['', Validators.required],
  }, { validators: group => group.get('senha')?.value === group.get('confirmation')?.value ? null : { mismatch: true } });

  readonly profile = this.fb.group({
    tipoPerfil: this.fb.control<typeof profiles[number][0]>('NaoInformado'),
    nivelSuporte: new FormControl<number | null>(null),
  });

  readonly sensitivities = this.fb.group({
    ruido: this.optionalNumber(), iluminacao: this.optionalNumber(),
    aglomeracao: this.optionalNumber(), odores: this.optionalNumber(), luzesPiscantes: this.optionalNumber(),
  });
  readonly consent = this.fb.control(false);
  readonly form = this.fb.group({ personal: this.personal, profile: this.profile, sensitivities: this.sensitivities, consent: this.consent });

  constructor() {
    this.profile.controls.tipoPerfil.valueChanges.pipe(takeUntilDestroyed()).subscribe(tipo => {
      if (tipo !== 'Autista') this.profile.controls.nivelSuporte.reset();
    });
    this.consent.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.consentError.set(false));
  }

  private optionalNumber() {
    return new FormControl<number | null>(null);
  }

  invalid(control: AbstractControl): boolean {
    return control.touched && control.invalid;
  }

  get confirmationInvalid(): boolean {
    const confirmation = this.personal.controls.confirmation;
    return confirmation.touched && (confirmation.invalid || this.personal.hasError('mismatch'));
  }

  goTo(step: number): void {
    this.error.set('');
    this.step.set(step);
    requestAnimationFrame(() => document.getElementById('step-heading')?.focus());
  }

  clearSensitive(): void {
    if (sensitiveProfile(this.profile.controls.tipoPerfil.value)) {
      this.profile.controls.tipoPerfil.setValue('NaoInformado');
    }
    this.profile.controls.nivelSuporte.reset();
    this.sensitivities.reset();
    this.consentError.set(false);
    document.getElementById('consent')?.focus();
  }

  submit(): void {
    if (this.pending()) return;
    if (this.step() === 0 && this.personal.invalid) {
      this.personal.markAllAsTouched();
      focusFirstError();
      return;
    }
    if (this.step() < 2) {
      this.goTo(this.step() + 1);
      return;
    }

    const { personal, profile, sensitivities, consent } = this.form.getRawValue();
    const hasSensitivities = Object.values(sensitivities).some(value => value !== null);
    if (!consent && (sensitiveProfile(profile.tipoPerfil) || hasSensitivities)) {
      this.consentError.set(true);
      focusFirstError();
      return;
    }

    this.error.set('');
    this.pending.set(true);
    this.auth.register({
      perfil: { nome: personal.nome.trim(), email: personal.email.trim(), ...profile },
      senha: personal.senha,
      consentimento: consent,
      sensibilidades: hasSensitivities ? sensitivities : null,
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.pending.set(false))).subscribe({
      next: () => void this.router.navigate(['/login'], { state: { registered: true } }),
      error: error => this.error.set(requestError(error, true)),
    });
  }
}
