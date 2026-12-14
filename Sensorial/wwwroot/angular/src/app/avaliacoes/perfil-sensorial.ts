import { Component, input, signal } from '@angular/core';
import { faixaDaIntensidade, FREQUENCIAS, INTENSIDADES, PerfilSensorial, resumoFrequencia, textoFrequencia, textoMedia } from './avaliacoes-dados';

@Component({
  selector: 'app-perfil-sensorial',
  templateUrl: './perfil-sensorial.html',
  styleUrl: './perfil-sensorial.css',
})
export class PerfilSensorialPainel {
  readonly perfil = input.required<PerfilSensorial>();
  readonly intensidades = INTENSIDADES;
  readonly frequencias = FREQUENCIAS;
  readonly textoMedia = textoMedia;
  readonly textoFrequencia = textoFrequencia;
  readonly resumoFrequencia = resumoFrequencia;
  readonly faixaDaIntensidade = faixaDaIntensidade;
  readonly segmentos = [0, 1, 2, 3, 4];
  readonly detalhesVisiveis = signal(false);
  readonly idsDetalhes = [...INTENSIDADES.map(item => item.perfil), ...FREQUENCIAS.map(item => item.campo)]
    .map(campo => 'dado-sensorial-' + campo).join(' ');
  readonly numeroResumido = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  readonly numeroDetalhado = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

  preenchimento(media: number, segmento: number): number {
    return Math.min(1, Math.max(0, media - segmento)) * 100;
  }
}
