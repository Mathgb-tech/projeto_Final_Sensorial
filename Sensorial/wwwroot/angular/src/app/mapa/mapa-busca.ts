import { RaioProximidade, RAIOS_PROXIMIDADE } from './proximidade';
import { Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { CampoPesquisa, CATEGORIAS } from './locais-dados';

export const TIPOS_PESQUISA = {
  nome: { rotulo: 'Nome do local', exemplo: 'Pesquisar nome do local' },
  cep: { rotulo: 'CEP', exemplo: 'Pesquisar por CEP' },
  bairro: { rotulo: 'Bairro', exemplo: 'Pesquisar por bairro' },
  endereco: { rotulo: 'Endereço', exemplo: 'Pesquisar por endereço' },
};

const ICONES = {
  Alimentação: 'utensils', Comércio: 'shopping-bag', Cultura: 'landmark', Educação: 'book-open',
  Hospedagem: 'bed-double', Lazer: 'tree-deciduous', Saúde: 'cross', Outros: 'ellipsis',
};

@Component({
  selector: 'app-mapa-busca',
  templateUrl: './mapa-busca.html',
  styleUrl: './mapa-busca.css',
  host: { '(document:click)': 'fecharFora($event)', '(keydown.escape)': 'esc($event)' },
})
export class MapaBusca {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly texto = input('');
  readonly mobile = input(false);
  readonly campo = input<CampoPesquisa>('nome');
  readonly textoChange = output<HTMLInputElement>();
  readonly campoChange = output<CampoPesquisa>();
  readonly categoria = input('');
  readonly personalizado = input(false);
  readonly erro = input('');
  readonly bloqueada = input(false);
  readonly perto = input(false);
  readonly raio = input<RaioProximidade>(50);
  readonly raios = RAIOS_PROXIMIDADE;
  readonly alternarProximidade = output<void>();
  readonly alterarRaio = output<RaioProximidade>();

  escolherRaio(evento: Event): void {
    const valor = Number((evento.target as HTMLSelectElement).value);
    const raio = this.raios.find(item => item === valor);
    if (raio !== undefined) this.alterarRaio.emit(raio);
  }

  readonly resultadosAbertos = input(false);
  readonly focarResultados = output<Event>();
  readonly buscar = output<void>();
  readonly cadastrar = output<void>();
  readonly filtrar = output<string>();
  readonly alternarPersonalizacao = output<void>();
  readonly menuAberto = signal(false);
  readonly tipos = TIPOS_PESQUISA;
  readonly opcoes = Object.keys(TIPOS_PESQUISA) as CampoPesquisa[];
  readonly categorias = Object.entries(ICONES).filter(([categoria]) => CATEGORIAS.includes(categoria));

  alternarMenu(): void {
    if (this.menuAberto()) this.fecharMenu(true);
    else {
      this.menuAberto.set(true);
      requestAnimationFrame(() =>
        this.host.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus());
    }
  }

  escolher(campo: CampoPesquisa): void {
    this.campoChange.emit(campo);
    this.fecharMenu(true);
  }

  fecharFora(evento: MouseEvent): void {
    const seletor = this.host.querySelector('.search-type');
    if (this.menuAberto() && seletor && !evento.composedPath().includes(seletor)) this.fecharMenu();
  }

  sairDoMenu(evento: FocusEvent): void {
    if (!this.host.querySelector('.search-type')?.contains(evento.relatedTarget as Node | null)) this.fecharMenu();
  }

  esc(evento: Event): void {
    if (!this.menuAberto()) return;
    evento.stopPropagation();
    this.fecharMenu(true);
  }

  navegarMenu(evento: KeyboardEvent): void {
    const botoes = [...this.host.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
    const atual = botoes.findIndex(botao => botao === evento.target);
    if (!botoes.length || atual < 0) return;
    let destino: number;
    switch (evento.key) {
      case 'ArrowDown': destino = (atual + 1) % botoes.length; break;
      case 'ArrowUp': destino = (atual - 1 + botoes.length) % botoes.length; break;
      case 'Home': destino = 0; break;
      case 'End': destino = botoes.length - 1; break;
      default: return;
    }
    evento.preventDefault();
    botoes[destino].focus();
  }

  private fecharMenu(focar = false): void {
    this.menuAberto.set(false);
    if (focar) this.host.querySelector<HTMLButtonElement>('#tipo-busca')?.focus();
  }
}
