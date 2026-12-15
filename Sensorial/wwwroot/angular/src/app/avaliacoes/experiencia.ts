import { Component, computed, input } from '@angular/core';
import { AvaliacaoPublica, faixaDaIntensidade, FREQUENCIAS, INTENSIDADES } from './avaliacoes-dados';
import { BarraIntensidade } from './barra-intensidade';
import { DadosDetalhados } from './dados-detalhados';

@Component({
  selector: 'app-experiencia',
  imports: [BarraIntensidade, DadosDetalhados],
  templateUrl: './experiencia.html',
  styleUrl: './experiencia.css',
})
export class Experiencia {
  readonly avaliacao = input.required<AvaliacaoPublica>();
  readonly intensidades = INTENSIDADES;
  readonly frequencias = FREQUENCIAS;
  readonly faixaDaIntensidade = faixaDaIntensidade;
  readonly inicial = computed(() => Array.from(this.avaliacao().nomeAutor.trim().normalize())[0]);
  readonly formatoVisita = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  readonly visita = computed(() => this.formatoVisita.format(new Date(this.avaliacao().dataVisita)));
}
