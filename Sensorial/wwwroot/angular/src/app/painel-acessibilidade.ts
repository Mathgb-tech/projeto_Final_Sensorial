import { Component, inject, input } from '@angular/core';
import { Acessibilidade } from './acessibilidade';

@Component({
  selector: 'app-painel-acessibilidade',
  templateUrl: './painel-acessibilidade.html',
  styleUrl: './painel-acessibilidade.css',
})
export class PainelAcessibilidade {
  readonly icone = input(false);
  protected readonly acessibilidade = inject(Acessibilidade);
}
