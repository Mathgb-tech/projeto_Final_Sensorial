import { Component, input, signal } from '@angular/core';

@Component({
  selector: 'app-dados-detalhados',
  template: `
    <button type="button" class="map-button map-button-plain" [class.com-icone]="icone()" [attr.aria-expanded]="aberto()"
      [attr.aria-controls]="painelId()" [attr.aria-describedby]="descricaoId()" (click)="aberto.set(!aberto())">
      @if (icone(); as simbolo) {
        <svg class="map-icon" aria-hidden="true"><use [attr.href]="'sensorial-mapa-icones.svg#' + simbolo"/></svg>
      }
      {{ aberto() ? ocultar() : mostrar() }}
      <svg class="map-icon seta" aria-hidden="true"><use href="sensorial-mapa-icones.svg#chevron-down"/></svg>
    </button>
    <div [id]="painelId()" [hidden]="!aberto()"><ng-content /></div>
  `,
  styles: `
    :host { display: block; margin-block-start: .75rem; border-block-start: 1px solid var(--divider); }
    button { width: 100%; min-height: 2.75rem; gap: .375rem; }
    button[aria-expanded='true'] .seta { transform: rotate(180deg); }
    .com-icone {
      justify-content: start; text-align: start; font-size: .875rem; scroll-margin-block-start: 3.25rem;
      -webkit-tap-highlight-color: transparent;
    }
    .com-icone .seta { margin-inline-start: auto; }
  `,
})
export class DadosDetalhados {
  readonly painelId = input.required<string>();
  readonly mostrar = input('Ver dados detalhados');
  readonly ocultar = input('Ocultar dados detalhados');
  readonly icone = input<string>();
  readonly descricaoId = input<string>();
  readonly aberto = signal(false);
}
