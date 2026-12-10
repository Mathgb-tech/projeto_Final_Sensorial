import { Component, input } from '@angular/core';
import { faixaDaIntensidade, FREQUENCIAS, INTENSIDADES, PerfilSensorial, textoFrequencia, textoMedia } from './avaliacoes-dados';

@Component({
  selector: 'app-perfil-sensorial',
  template: `
    @let dados = perfil();
    @if (dados.totalAvaliacoes === 0) {
      <p class="sem-avaliacoes">Este local ainda não possui avaliações sensoriais.</p>
    } @else {
      <p class="total">{{ dados.totalAvaliacoes }} {{ dados.totalAvaliacoes === 1 ? 'avaliação' : 'avaliações' }} · Escala de intensidade de 1 a 5</p>
      <dl class="intensidades">
        @for (item of intensidades; track item.perfil) {
          @let medida = dados[item.perfil];
          @let faixa = faixaDaIntensidade(medida.media);
          <div class="medida">
            <dt>{{ item.titulo }}</dt>
            <dd>
              <strong [class.sem-dados]="medida.media === null">{{ faixa ? faixa + ' · ' : '' }}{{ textoMedia(medida.media) }}</strong>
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
    .total, .sem-avaliacoes, .respostas, .sem-dados, .frequencias dd { color: var(--muted); }
    .total { margin-bottom: .75rem; font-size: .875rem; }
    dl { display: grid; gap: .4375rem; margin: 0; }
    .medida { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.75fr); gap: .5rem; }
    dt { font-weight: 700; font-size: .9375rem; }
    dd { margin: 0; font-size: .875rem; overflow-wrap: anywhere; }
    .intensidades dd { display: flex; justify-content: space-between; flex-wrap: wrap; column-gap: .5rem; }
    strong { color: var(--mineral-deep); }
    .frequencias { margin-top: .75rem; padding-top: .75rem; border-top: 1px solid var(--divider); }
  `,
})
export class PerfilSensorialPainel {
  readonly perfil = input.required<PerfilSensorial>();
  readonly intensidades = INTENSIDADES;
  readonly frequencias = FREQUENCIAS;
  readonly textoMedia = textoMedia;
  readonly textoFrequencia = textoFrequencia;
  readonly faixaDaIntensidade = faixaDaIntensidade;
}
