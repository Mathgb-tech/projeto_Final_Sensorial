import { Component, input } from '@angular/core';
import { FREQUENCIAS, INTENSIDADES, PerfilSensorial, textoFrequencia, textoMedia } from './avaliacoes-dados';

@Component({
  selector: 'app-perfil-sensorial',
  template: `
    @let dados = perfil();
    @if (dados.totalAvaliacoes === 0) {
      <div class="sem-avaliacoes">
        <p><strong>Este local ainda não possui avaliações sensoriais.</strong></p>
        <p>Seja a primeira pessoa a compartilhar sua experiência.</p>
      </div>
    } @else {
      <p class="total">{{ dados.totalAvaliacoes }} {{ dados.totalAvaliacoes === 1 ? 'avaliação' : 'avaliações' }}</p>
      <dl class="intensidades">
        @for (item of intensidades; track item.perfil) {
          @let medida = dados[item.perfil];
          <div class="medida">
            <dt>{{ item.titulo }}</dt>
            <dd>
              <strong>{{ textoMedia(medida.media) }}</strong>
              @if (medida.media !== null) {
                <div class="escala" aria-hidden="true">
                  <div class="barra"><span [style.width.%]="medida.media / 5 * 100"></span></div>
                  <div class="extremos"><span>1 · Muito baixa</span><span>5 · Muito alta</span></div>
                </div>
                <span class="sr-only">Escala de um (muito baixa) a cinco (muito alta).</span>
              }
              <span class="respostas">{{ medida.quantidade }} {{ medida.quantidade === 1 ? 'resposta' : 'respostas' }}</span>
            </dd>
          </div>
        }
      </dl>
      <dl class="frequencias">
        @for (item of frequencias; track item.campo) {
          <div class="medida">
            <dt>{{ item.titulo }}</dt>
            <dd>{{ textoFrequencia(dados[item.campo]) }}</dd>
          </div>
        }
      </dl>
    }
  `,
  styles: `
    :host { display: block; }
    .sem-avaliacoes { background: var(--panel); padding: var(--space-3); border-radius: var(--radius); }
    .sem-avaliacoes p + p { color: var(--muted); margin-top: var(--space-1); }
    .total { font-size: .86rem; color: var(--muted); margin-bottom: var(--space-3); }
    dl { display: grid; gap: var(--space-2); margin: 0; }
    .medida { padding: var(--space-3); background: var(--canvas); border: 1px solid var(--divider); border-radius: var(--radius); }
    dt { font-weight: 650; }
    dd { display: grid; gap: var(--space-1); margin: 0; font-size: .875rem; }
    .barra { height: .52rem; overflow: hidden; background: var(--sea-glass); border-radius: 1rem; }
    .barra span { display: block; height: 100%; background: var(--mineral); }
    .extremos { display: flex; justify-content: space-between; gap: var(--space-1); color: var(--muted); font-size: .75rem; }
    .respostas { color: var(--muted); font-size: .81rem; }
    .frequencias { margin-top: var(--space-3); }
  `,
})
export class PerfilSensorialPainel {
  readonly perfil = input.required<PerfilSensorial>();
  readonly intensidades = INTENSIDADES;
  readonly frequencias = FREQUENCIAS;
  readonly textoMedia = textoMedia;
  readonly textoFrequencia = textoFrequencia;
}
