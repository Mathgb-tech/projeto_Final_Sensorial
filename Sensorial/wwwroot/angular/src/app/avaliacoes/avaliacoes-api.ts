import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { AvaliacaoPropria, AvaliacaoPublica, DadosAvaliacao, LIMITE_AVALIACOES, PerfilSensorial } from './avaliacoes-dados';

@Injectable({ providedIn: 'root' })
export class AvaliacoesApi {
  private readonly http = inject(HttpClient);

  perfil(id: number) {
    return this.http.get<PerfilSensorial>(this.local(id) + '/perfil-sensorial');
  }

  listar(id: number, pagina: number) {
    return this.http.get<AvaliacaoPublica[]>(this.local(id) + '/avaliacoes', {
      params: { pagina, limite: LIMITE_AVALIACOES },
    });
  }

  propria(id: number) {
    return this.http.get<AvaliacaoPropria>(this.local(id) + '/avaliacoes/minha');
  }

  cadastrar(id: number, dados: DadosAvaliacao) {
    return this.http.post<AvaliacaoPropria>(this.local(id) + '/avaliacoes', dados);
  }

  atualizar(id: number, dados: DadosAvaliacao) {
    return this.http.put<AvaliacaoPropria>(this.local(id) + '/avaliacoes/minha', dados);
  }

  excluir(id: number) {
    return this.http.delete<void>(this.local(id) + '/avaliacoes/minha');
  }

  private local(id: number): string {
    return environment.apiUrl + '/locais/' + id;
  }
}
