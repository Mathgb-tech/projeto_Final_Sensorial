import { Component, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';

const POSICOES = ['recolhido', 'intermediario', 'expandido'] as const;
const TECLAS: Partial<Record<string, number>> = { ArrowUp: 1, ArrowDown: -1, Home: -2, End: 2 };
export type PosicaoPainel = typeof POSICOES[number];

@Component({
  selector: 'app-mapa-sheet',
  templateUrl: './mapa-sheet.html',
  styleUrl: './mapa-sheet.css',
  host: {
    '[class.mobile]': 'mobile()',
    '[attr.data-posicao]': 'mobile() ? posicao() : null',
    '[style.--arraste]': 'arraste() + "px"',
    '[class.arrastando]': 'arrastando()',
  },
})
export class MapaSheet {
  readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly mobile = input.required<boolean>();
  readonly posicao = input.required<PosicaoPainel>();
  readonly maximo = input<PosicaoPainel>('expandido');
  readonly titulo = input.required<string>();
  readonly resumo = input('');
  readonly mudouPosicao = output<PosicaoPainel>();
  readonly arraste = signal(0);
  readonly arrastando = signal(false);
  private readonly alca = viewChild<ElementRef<HTMLButtonElement>>('alca');
  private readonly conteudo = viewChild.required<ElementRef<HTMLElement>>('conteudo');
  private gesto?: { id: number; y: number; altura: number; posicao: PosicaoPainel };
  private ignorarClique = false;

  constructor() {
    effect(() => {
      if (!this.mobile()) this.limparGesto();
    });
  }

  focarAlca(): void {
    this.alca()?.nativeElement.focus({ preventScroll: true });
  }

  inicioConteudo(): void {
    if (this.mobile()) this.conteudo().nativeElement.scrollTop = 0;
  }

  podeExpandir(): boolean {
    return this.posicao() !== this.maximo();
  }

  mover(delta: number): void {
    const index = POSICOES.indexOf(this.posicao());
    const proxima = POSICOES[Math.max(0, Math.min(POSICOES.indexOf(this.maximo()), index + delta))];
    if (proxima !== this.posicao()) this.mudouPosicao.emit(proxima);
  }

  acionar(evento: MouseEvent): void {
    if (evento.detail !== 0 && this.ignorarClique) {
      this.ignorarClique = false;
      return;
    }
    this.mover(this.podeExpandir() ? 1 : -1);
  }

  teclado(evento: KeyboardEvent): void {
    const delta = TECLAS[evento.key];
    if (delta === undefined) return;
    evento.preventDefault();
    this.mover(delta);
  }

  iniciar(evento: PointerEvent): void {
    if (!evento.isPrimary || evento.button !== 0 || this.gesto) return;
    this.ignorarClique = false;
    this.gesto = { id: evento.pointerId, y: evento.clientY, altura: this.elemento.clientHeight, posicao: this.posicao() };
    (evento.currentTarget as HTMLElement).setPointerCapture(evento.pointerId);
  }

  acompanhar(evento: PointerEvent): void {
    if (this.gesto?.id !== evento.pointerId) return;
    if (this.gesto.posicao !== this.posicao() || this.gesto.altura !== this.elemento.clientHeight) {
      this.ignorarClique = true;
      this.finalizar(evento, true);
      return;
    }
    const distancia = this.gesto.y - evento.clientY;
    if (Math.abs(distancia) > 6) this.arrastando.set(true);
    if (this.arrastando()) this.arraste.set(distancia);
  }

  finalizar(evento: PointerEvent, cancelado = false): void {
    if (this.gesto?.id !== evento.pointerId) return;
    const distancia = this.gesto.y - evento.clientY;
    const mudou = this.arrastando();
    const mesmoPainel = this.gesto.posicao === this.posicao() && this.gesto.altura === this.elemento.clientHeight;
    this.limparGesto();
    if (mudou) this.ignorarClique = true;
    if (!cancelado && mesmoPainel && mudou && Math.abs(distancia) > 36) this.mover(distancia > 0 ? 1 : -1);
  }

  private limparGesto(): void {
    this.gesto = undefined;
    this.arrastando.set(false);
    this.arraste.set(0);
  }
}
