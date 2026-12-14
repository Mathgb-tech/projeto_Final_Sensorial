import { Component, input } from '@angular/core';
import { faixaDaIntensidade, FREQUENCIAS, INTENSIDADES, PerfilSensorial, resumoFrequencia, textoFrequencia, textoMedia } from './avaliacoes-dados';
import { DadosDetalhados } from './dados-detalhados';

@Component({
  selector: 'app-perfil-sensorial',
  imports: [DadosDetalhados],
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

  preenchimento(media: number, segmento: number): number {
    return Math.min(1, Math.max(0, media - segmento)) * 100;
  }
}
