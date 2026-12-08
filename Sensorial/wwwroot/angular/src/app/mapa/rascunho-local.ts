import { Injectable, signal } from '@angular/core';
import type { Coordenada, LocalResposta } from './locais-dados';

export interface DadosRascunho {
  nome: string;
  tipo: LocalResposta['tipo'] | '';
  categoria: string;
  endereco: string;
  cep: string;
  numero: string;
  descricao: string;
}

const INICIAL: DadosRascunho = {
  nome: '', tipo: '', categoria: '', endereco: '', cep: '', numero: '', descricao: '',
};

@Injectable({ providedIn: 'root' })
export class RascunhoLocal {
  readonly ponto = signal<Coordenada | null>(null);
  readonly etapa = signal<1 | 2 | 3>(1);
  dados: DadosRascunho = { ...INICIAL };

  limpar(): void {
    this.ponto.set(null);
    this.etapa.set(1);
    this.dados = { ...INICIAL };
  }
}
