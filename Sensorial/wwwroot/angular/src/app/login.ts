import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService, requestError } from './auth';
import { AuthLayout } from './auth-layout';
import { INTENCAO_CADASTRO, parametrosDeAcesso, localDaIntencao } from './auth-destino';
import { focusFirstError, passwordBytes } from './forms';

@Component({
  imports: [AuthLayout, ReactiveFormsModule, RouterLink],
  template: `
    <app-auth-layout>
      <header class="page-heading">
        <h1>Entre na sua conta</h1>
        <p>Entre para contribuir no mapa e acessar seu perfil privado.</p>
      </header>
      @if (registered) {
        <p class="notice" role="status">Conta criada. Entre com seu e-mail e senha.</p>
      }
      @if (retomarCadastro) {
        <p class="notice" role="status">{{ sessaoExpirada ? 'Sua sessão expirou. Entre novamente para retomar o cadastro do local.' : 'Entre para cadastrar um novo local no mapa.' }}</p>
      }
      @if (localParaAvaliar !== null) {
        <p class="notice" role="status">{{ sessaoExpirada ? 'Sua sessão expirou. Entre novamente para retomar sua avaliação.' : 'Entre para avaliar o local que você selecionou.' }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="login-email">E-mail</label>
          <input id="login-email" name="email" type="email" autocomplete="username" spellcheck="false"
            maxlength="150" required formControlName="email"
            [attr.aria-invalid]="email.touched && email.invalid"
            [attr.aria-describedby]="email.touched && email.invalid ? 'login-email-error' : null">
          @if (email.touched && email.invalid) {
            <p class="field-error" id="login-email-error">Informe um e-mail válido.</p>
          }
        </div>
        <div class="field">
          <label for="login-password">Senha</label>
          <div class="password-field">
            <input id="login-password" name="password" [type]="visible() ? 'text' : 'password'"
              autocomplete="current-password" maxlength="72" required formControlName="password"
              [attr.aria-invalid]="password.touched && password.invalid"
              [attr.aria-describedby]="password.touched && password.invalid ? 'login-password-error' : null">
            <button type="button" class="text-button" (click)="visible.set(!visible())">
              {{ visible() ? 'Ocultar' : 'Mostrar' }}<span class="sr-only"> senha</span>
            </button>
          </div>
          @if (password.touched && password.invalid) {
            <p class="field-error" id="login-password-error">{{ password.hasError('required') ? 'Informe sua senha.' : 'Use uma senha de até 72 bytes.' }}</p>
          }
        </div>
        @if (error()) { <p class="error-notice" role="alert">{{ error() }}</p> }
        <button class="primary full" type="submit" [disabled]="pending()">
          {{ pending() ? 'Entrando…' : 'Entrar' }}
        </button>
      </form>
      <p class="switch-page">Primeira vez no Sensorial? <a routerLink="/cadastro" [queryParams]="intencao" [state]="{sessaoExpirada}">Crie sua conta</a></p>
    </app-auth-layout>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly intencao = parametrosDeAcesso(this.query.get('acao'), this.query.get('local'), this.query.get('retorno'));
  readonly retomarCadastro = this.query.get('acao') === INTENCAO_CADASTRO;
  readonly localParaAvaliar = localDaIntencao(this.query.get('acao'), this.query.get('local'));
  readonly sessaoExpirada = this.router.currentNavigation()?.extras.state?.['sessaoExpirada'] === true;
  readonly registered = this.router.currentNavigation()?.extras.state?.['registered'] === true;
  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    password: ['', [Validators.required, Validators.maxLength(72), passwordBytes]],
  });
  readonly email = this.form.controls.email;
  readonly password = this.form.controls.password;
  readonly visible = signal(false);
  readonly pending = signal(false);
  readonly error = signal('');

  submit(): void {
    if (this.pending()) return;
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstError();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.pending.set(true);
    this.auth.login(email.trim(), password).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.pending.set(false))).subscribe({
      next: () => {
        if (this.intencao && 'retorno' in this.intencao) {
          void this.router.navigate([this.intencao.retorno === 'inicio' ? '/' : '/meu-perfil']);
        } else {
          void this.router.navigate(['/mapa'], { queryParams: this.intencao });
        }
      },
      error: error => this.error.set(requestError(error)),
    });
  }
}
