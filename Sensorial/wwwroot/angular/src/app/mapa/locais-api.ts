import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { carregarPaginas, FiltroLocais, LocalResposta, TAMANHO_PAGINA } from './locais-dados';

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

  detalhes(id: number) {
    return this.http.get<LocalResposta>(this.url + '/' + id);
  }
}
