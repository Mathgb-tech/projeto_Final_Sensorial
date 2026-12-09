import { effect, inject, Injectable } from '@angular/core';
import { AuthService } from '../auth';
import { DadosAvaliacao } from './avaliacoes-dados';

@Injectable({ providedIn: 'root' })
export class RascunhoAvaliacao {
  private readonly auth = inject(AuthService);
  private rascunho?: {
    identidade: object;
    localId: number;
    avaliacaoId: number | null;
    dados: DadosAvaliacao;
  };

  constructor() {
    effect(() => {
      if (this.auth.identidade() !== this.rascunho?.identidade) this.rascunho = undefined;
    });
  }

  guardar(localId: number, avaliacaoId: number | null, dados: DadosAvaliacao): void {
    const identidade = this.auth.identidade();
    if (identidade?.sub) this.rascunho = { identidade, localId, avaliacaoId, dados };
  }

  recuperar(localId: number, avaliacaoId: number | null): DadosAvaliacao | undefined {
    const rascunho = this.rascunho;
    this.rascunho = undefined;
    if (rascunho?.identidade === this.auth.identidade() && rascunho?.localId === localId &&
        rascunho.avaliacaoId === avaliacaoId) return rascunho.dados;
    return undefined;
  }
}
