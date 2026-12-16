import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService, profiles, requestError, sensitiveProfile, sensoryFields } from './auth';
import { AuthSplitLayout } from './auth-split-layout';
import { parametrosDeAcesso } from './auth-destino';
import { ESCALA } from './avaliacoes/avaliacoes-dados';
import { focusFirstError, passwordBytes, protegerRecarga } from './forms';

@Component({
  imports: [AuthSplitLayout, ReactiveFormsModule, RouterLink],
  templateUrl: './registration.html',
  styleUrls: ['./auth-form.css', './registration.css'],
  host: { '(window:beforeunload)': 'antesDeRecarregar($event)' },
})
export class RegistrationPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly intencao = parametrosDeAcesso(this.query.get('acao'), this.query.get('local'), this.query.get('retorno'));
  readonly sessaoExpirada = this.router.currentNavigation()?.extras.state?.['sessaoExpirada'] === true;
  readonly steps = ['Dados da conta', 'Perfil sensorial opcional'];
  readonly profiles = profiles;
  readonly sensoryFields = sensoryFields;
  readonly scale = ESCALA;
  readonly sensivel = sensitiveProfile;
  readonly step = signal(0);
  readonly senhaVisivel = signal(false);
  readonly confirmacaoVisivel = signal(false);
  readonly pending = signal(false);
  readonly error = signal('');
  readonly emailDuplicado = signal(false);
  private concluido = false;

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
    this.sensitivities.disable();
    this.profile.controls.tipoPerfil.valueChanges.pipe(takeUntilDestroyed()).subscribe(tipo => {
      if (tipo !== 'Autista') this.profile.controls.nivelSuporte.reset();
    });
    this.personal.controls.email.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.emailDuplicado.set(false));
    this.consent.valueChanges.pipe(takeUntilDestroyed()).subscribe(aceito => {
      if (aceito) {
        this.sensitivities.enable();
        return;
      }
      this.sensitivities.disable();
      if (sensitiveProfile(this.profile.controls.tipoPerfil.value)) this.profile.controls.tipoPerfil.setValue('NaoInformado');
      this.profile.controls.nivelSuporte.reset();
      this.sensitivities.reset();
    });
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
    this.senhaVisivel.set(false);
    this.confirmacaoVisivel.set(false);
    this.step.set(step);
    requestAnimationFrame(() => {
      document.getElementById('registration-steps')?.scrollIntoView({ block: 'start' });
      document.getElementById('step-heading')?.focus({ preventScroll: true });
    });
  }

  camposOpcionais(): void {
    if (this.validarConta()) this.goTo(1);
  }

  podeSair(): boolean {
    return this.concluido || (!this.pending() &&
      (!this.form.dirty || window.confirm('Descartar o preenchimento do cadastro?')));
  }

  antesDeRecarregar(evento: BeforeUnloadEvent): void {
    protegerRecarga(evento, !this.concluido && (this.form.dirty || this.pending()));
  }

  private validarConta(): boolean {
    if (!this.personal.invalid) return true;
    if (this.step() !== 0) this.goTo(0);
    this.personal.markAllAsTouched();
    focusFirstError();
    return false;
  }

  submit(semPerfilSensorial = false): void {
    if (this.pending() || !this.validarConta()) return;
    if (semPerfilSensorial) this.consent.setValue(false);
    const { personal, profile, sensitivities, consent } = this.form.getRawValue();
    const tipoPerfil = consent || !sensitiveProfile(profile.tipoPerfil)
      ? profile.tipoPerfil : 'NaoInformado';
    this.error.set('');
    this.pending.set(true);
    this.auth.register({
      perfil: { nome: personal.nome.trim(), email: personal.email.trim(), tipoPerfil,
        nivelSuporte: consent && tipoPerfil === 'Autista' ? profile.nivelSuporte : null },
      senha: personal.senha,
      consentimento: consent,
      sensibilidades: consent && Object.values(sensitivities).some(valor => valor !== null) ? sensitivities : null,
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.pending.set(false))).subscribe({
      next: () => {
        this.concluido = true;
        void this.router.navigate(['/login'], { queryParams: this.intencao, state: { registered: true, sessaoExpirada: this.sessaoExpirada } });
      },
      error: erro => {
        if (erro.status === 409) {
          if (this.step() !== 0) this.goTo(0);
          this.emailDuplicado.set(true);
          focusFirstError();
        } else {
          this.error.set(requestError(erro, true));
        }
      },
    });
  }
}
