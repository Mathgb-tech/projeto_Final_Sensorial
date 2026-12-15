import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-auth-layout',
  imports: [RouterLink],
  template: `
    <div class="account-page">
      <header class="account-top">
        <a routerLink="/mapa">
          <svg aria-hidden="true"><use href="sensorial-mapa-icones.svg#arrow-left"/></svg>
          Voltar ao mapa
        </a>
        <img src="sensorial-logo-mark-mineral.svg" alt="Sensorial" width="48" height="48">
      </header>
      <main id="conteudo" tabindex="-1" class="auth-main">
        <div class="auth-content"><ng-content /></div>
      </main>
    </div>
  `,
})
export class AuthLayout {}
