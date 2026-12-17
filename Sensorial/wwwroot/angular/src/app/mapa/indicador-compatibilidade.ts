import { Acessibilidade } from '../acessibilidade';
import { afterRenderEffect, Component, computed, inject, ElementRef, input, viewChild } from '@angular/core';
import type { CompatibilidadeVisual } from './compatibilidade-visual';

@Component({
  selector: 'app-indicador-compatibilidade',
  templateUrl: './indicador-compatibilidade.html',
  styleUrl: './indicador-compatibilidade.css',
})
export class IndicadorCompatibilidade {
  private readonly acessibilidade = inject(Acessibilidade);
  readonly indice = input.required<CompatibilidadeVisual | null>();
  readonly ativo = input.required<boolean>();
  private readonly valor = computed(() => this.indice()?.valor ?? null);
  private readonly arco = viewChild<ElementRef<SVGCircleElement>>('arco');
  private ultimoValor: number | null = null;
  private animarAoReabrir = true;

  constructor() {
    afterRenderEffect({ write: limpar => {
      if (!this.ativo()) {
        this.animarAoReabrir = true;
        return;
      }
      const valor = this.valor();
      const arco = this.arco()?.nativeElement;
      if (valor === null || !arco || (valor === this.ultimoValor && !this.animarAoReabrir)) return;
      this.ultimoValor = valor;
      this.animarAoReabrir = false;

      const movimentoReduzido = matchMedia('(prefers-reduced-motion: reduce)');
      if (valor === 0 || this.acessibilidade.reduzirMovimento()) return;
      const animacao = arco.animate({ strokeDashoffset: [100, 100 - valor] }, {
        duration: 800, easing: 'cubic-bezier(.22, .7, .32, 1)',
      });
      const cancelar = () => animacao.cancel();
      movimentoReduzido.addEventListener('change', cancelar);
      limpar(() => {
        cancelar();
        movimentoReduzido.removeEventListener('change', cancelar);
      });
    } });
  }
}
