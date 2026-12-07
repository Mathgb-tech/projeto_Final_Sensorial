import { Component } from '@angular/core';

@Component({
  selector: 'app-auth-layout',
  template: `
    <div class="auth-layout">
      <section class="brand-panel" aria-label="Sensorial">
        <img class="wordmark" src="sensorial-logo-horizontal-mineral.svg"
          alt="Sensorial" width="380" height="120" fetchpriority="high" translate="no">
        <div class="brand-art" aria-hidden="true">
          <span class="contour contour-outer"></span>
          <span class="contour contour-middle"></span>
          <span class="contour contour-inner"></span>
          <img src="sensorial-logo-mark-mineral.svg" alt="" width="200" height="200">
        </div>
        <div class="brand-copy">
          <p>Conheça o ambiente<br>antes de chegar.</p>
          <span>Um mapa colaborativo de experiências sensoriais.</span>
        </div>
      </section>
      <main id="conteudo" tabindex="-1" class="auth-main">
        <div class="auth-content"><ng-content /></div>
      </main>
    </div>
  `,
})
export class AuthLayout {}
