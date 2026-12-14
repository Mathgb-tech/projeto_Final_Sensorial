import { Component, input, signal } from '@angular/core';

@Component({
  selector: 'app-dados-detalhados',
  template: `
    <button type="button" class="map-button map-button-plain" [attr.aria-expanded]="aberto()"
      [attr.aria-controls]="painelId()" (click)="aberto.set(!aberto())">
      {{ aberto() ? ocultar() : mostrar() }}
      <svg class="map-icon" aria-hidden="true"><use href="sensorial-mapa-icones.svg#chevron-down"/></svg>
    </button>
    <div [id]="painelId()" [hidden]="!aberto()"><ng-content /></div>
  `,
  styles: `
    :host { display: block; margin-block-start: .75rem; border-block-start: 1px solid var(--divider); }
    button { width: 100%; min-height: 2.75rem; gap: .375rem; }
    button[aria-expanded='true'] svg { transform: rotate(180deg); }
  `,
})
export class DadosDetalhados {
  readonly painelId = input.required<string>();
  readonly mostrar = input('Ver dados detalhados');
  readonly ocultar = input('Ocultar dados detalhados');
  readonly aberto = signal(false);
}
