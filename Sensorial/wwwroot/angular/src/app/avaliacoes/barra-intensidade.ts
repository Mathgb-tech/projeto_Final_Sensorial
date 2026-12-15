import { Component, input } from '@angular/core';

@Component({
  selector: 'app-barra-intensidade',
  host: { 'aria-hidden': 'true' },
  template: `
    @for (segmento of segmentos; track segmento) {
      <span><i [style.inline-size.%]="preenchimento(valor(), segmento)"></i></span>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: .25rem; }
    span { block-size: .375rem; border-radius: 1rem; background: var(--divider); overflow: hidden; }
    i { display: block; block-size: 100%; background: var(--mineral); }
  `,
})
export class BarraIntensidade {
  readonly valor = input.required<number>();
  readonly segmentos = [0, 1, 2, 3, 4];

  preenchimento(valor: number, segmento: number): number {
    return Math.min(1, Math.max(0, valor - segmento)) * 100;
  }
}
