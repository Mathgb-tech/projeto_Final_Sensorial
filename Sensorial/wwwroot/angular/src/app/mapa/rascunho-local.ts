import { effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../auth';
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

  private readonly auth = inject(AuthService);
  private identidade: object | null = null;

  constructor() {
    effect(() => {
      const atual = this.auth.identidade();
      if (this.identidade && this.identidade !== atual) this.limpar();
    });
  }

  preparar(): void {
    const atual = this.auth.identidade();
    if (atual !== this.identidade) this.limpar();
    this.identidade = atual;
  }

  limpar(): void {
    this.identidade = null;
    this.ponto.set(null);
    this.etapa.set(1);
    this.dados = { ...INICIAL };
  }
}
