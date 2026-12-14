import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, EMPTY } from 'rxjs';
import { AuthService } from '../auth';
import { environment } from '../../environments/environment';
import { CadastroLocal, carregarPaginas, ConsultaDuplicidade, FiltroLocais, LocalResposta, PossivelDuplicado, TAMANHO_PAGINA } from './locais-dados';
import { LocalRecomendado } from './recomendacoes-dados';

@Injectable({ providedIn: 'root' })
export class LocaisApi {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = environment.apiUrl + '/locais';

  pagina(filtro: FiltroLocais, pagina: number, limite: number) {
    return this.http.get<LocalResposta[]>(this.url, { params: { ...filtro, pagina, limite } });
  }

  regiao(filtro: FiltroLocais) {
    return carregarPaginas(pagina => this.pagina(filtro, pagina, TAMANHO_PAGINA), item => item.id);
  }

  paginaRecomendada(filtro: FiltroLocais, pagina: number, limite: number, sessao: string) {
    return defer(() => this.auth.token() === sessao
      ? this.http.get<LocalRecomendado[]>(this.url + '/recomendacoes', { params: { ...filtro, pagina, limite } })
      : EMPTY);
  }

  regiaoRecomendada(filtro: FiltroLocais, sessao: string) {
    return carregarPaginas(pagina => this.paginaRecomendada(filtro, pagina, TAMANHO_PAGINA, sessao), item => item.local.id);
  }

  possiveisDuplicados(entrada: ConsultaDuplicidade) {
    return this.http.post<PossivelDuplicado[]>(this.url + '/possiveis-duplicados', entrada);
  }

  cadastrar(entrada: CadastroLocal) {
    return this.http.post<LocalResposta>(this.url, entrada);
  }

  detalhes(id: number) {
    return this.http.get<LocalResposta>(this.url + '/' + id);
  }
}
