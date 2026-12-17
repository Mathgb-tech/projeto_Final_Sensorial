import { Acessibilidade } from './acessibilidade';
import { DOCUMENT } from '@angular/common';
import { Component, effect, inject, input, signal } from '@angular/core';

const INTERVALO_MS = 4650;
const PAUSA_MANUAL_MS = 2350;
const FOTOS = 'imagens/autenticacao/';

@Component({
  selector: 'app-auth-carousel',
  templateUrl: './auth-carousel.html',
  styleUrl: './auth-carousel.css',
  host: {
    '(document:visibilitychange)': 'atualizarVisibilidade()',
  },
})
export class AuthCarousel {
  private readonly acessibilidade = inject(Acessibilidade);
  private readonly documento = inject(DOCUMENT);
  private readonly abaVisivel = signal(!this.documento.hidden);

  readonly formularioEmUso = input.required<boolean>();
  protected readonly slides = [
    {
      imagem: FOTOS + 'elevador-lacerda.webp',
      titulo: 'Conheça Salvador no seu ritmo.',
      descricao: 'Mais informação. Mais autonomia.',
    },
    {
      imagem: FOTOS + 'caminho-arborizado.webp',
      titulo: 'Explore no seu próprio ritmo.',
      descricao: 'Cada pessoa percebe o mundo de uma maneira.',
    },
    {
      imagem: FOTOS + 'biblioteca.webp',
      titulo: 'Conheça o ambiente antes de chegar.',
      descricao: 'Encontre informações que ajudem a planejar sua próxima visita.',
    },
    {
      imagem: 'imagens/home/mapa.webp',
      titulo: 'Descubra lugares compatíveis com você.',
      descricao: 'Explore o mapa e consulte informações sensoriais compartilhadas pela comunidade.',
    },
  ];
  protected readonly ativo = signal(0);
  private readonly selecaoManual = signal(0);
  private aguardarAposSelecao = false;
  protected readonly requisitadas = signal(new Set([0]));
  protected readonly falhas = signal(new Set<number>());

  constructor() {
    effect((limpar) => {
      const atual = this.ativo();
      this.selecaoManual();
      if (this.acessibilidade.reduzirMovimento() || !this.abaVisivel() || this.formularioEmUso()) return;
      const intervalo = INTERVALO_MS + (this.aguardarAposSelecao ? PAUSA_MANUAL_MS : 0);

      const temporizador = setTimeout(() => {
        this.aguardarAposSelecao = false;
        this.selecionar(atual + 1);
      }, intervalo);
      limpar(() => clearTimeout(temporizador));
    });
  }

  protected selecionar(indice: number): void {
    const proximo = this.circular(indice);
    this.requisitarVizinhas(proximo);
    this.ativo.set(proximo);
  }

  protected selecionarManual(indice: number): void {
    this.aguardarAposSelecao = true;
    this.selecionar(indice);
    this.selecaoManual.update((versao) => versao + 1);
  }

  protected navegarComTeclado(evento: KeyboardEvent): void {
    if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;

    evento.preventDefault();
    this.selecionarManual(this.ativo() + (evento.key === 'ArrowLeft' ? -1 : 1));
  }

  protected atualizarVisibilidade(): void {
    this.abaVisivel.set(!this.documento.hidden);
  }

  protected imagemCarregada(indice: number): void {
    if (indice === 0) this.requisitarVizinhas(this.ativo());
  }

  protected imagemIndisponivel(indice: number): void {
    this.falhas.update((falhas) => new Set([...falhas, indice]));
    this.imagemCarregada(indice);
  }

  private requisitarVizinhas(indice: number): void {
    const vizinhas = [indice, this.circular(indice - 1), this.circular(indice + 1)];
    this.requisitadas.update((imagens) => new Set([...imagens, ...vizinhas]));
  }

  private circular(indice: number): number {
    return (indice + this.slides.length) % this.slides.length;
  }
}
