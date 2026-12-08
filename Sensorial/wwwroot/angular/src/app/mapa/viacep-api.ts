import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import type { EnderecoViaCep } from './cep';

@Injectable({ providedIn: 'root' })
export class ViaCepApi {
  private readonly http = inject(HttpClient);

  consultar(cep: string) {
    return this.http.get<EnderecoViaCep | null>('https://viacep.com.br/ws/' + cep + '/json/', { timeout: 8000 });
  }
}
