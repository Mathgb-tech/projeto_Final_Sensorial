import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AuthService, requestError } from './auth';

@Component({
  template: `
    <main id="conteudo" tabindex="-1" class="profile-page">
      <div>
        @if (name()) {
          <h1>Boas-vindas, {{ name() }}!</h1>
        } @else if (error()) {
          <h1>Seu perfil</h1>
          <p class="error-notice" role="alert">{{ error() }}</p>
        } @else {
          <h1>Seu perfil</h1>
          <p role="status">Carregando seu perfil…</p>
        }
        <button class="primary" type="button" (click)="logout()">Sair da conta</button>
      </div>
    </main>
  `,
})
export class ProfilePage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly name = signal('');
  readonly error = signal('');

  constructor() {
    this.auth.profile().pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe({
      next: profile => this.name.set(profile.nome),
      error: error => this.error.set(requestError(error)),
    });
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }
}
