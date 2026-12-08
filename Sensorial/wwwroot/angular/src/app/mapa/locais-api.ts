import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { CadastroLocal, carregarPaginas, ConsultaDuplicidade, FiltroLocais, LocalResposta, PossivelDuplicado, TAMANHO_PAGINA } from './locais-dados';

@Injectable({ providedIn: 'root' })
export class LocaisApi {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl + '/locais';

  pagina(filtro: FiltroLocais, pagina: number, limite: number) {
    return this.http.get<LocalResposta[]>(this.url, { params: { ...filtro, pagina, limite } });
  }

  regiao(filtro: FiltroLocais) {
    return carregarPaginas(pagina => this.pagina(filtro, pagina, TAMANHO_PAGINA));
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
