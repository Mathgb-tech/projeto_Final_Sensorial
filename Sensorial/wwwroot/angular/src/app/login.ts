import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService, requestError } from './auth';
import { AuthSplitLayout } from './auth-split-layout';
import { INTENCAO_CADASTRO, parametrosDeAcesso, localDaIntencao } from './auth-destino';
import { focusFirstError, passwordBytes } from './forms';

@Component({
  imports: [AuthSplitLayout, ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css',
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
