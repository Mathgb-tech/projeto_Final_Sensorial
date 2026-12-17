import { PainelAcessibilidade } from './painel-acessibilidade';
import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthCarousel } from './auth-carousel';

@Component({
  selector: 'app-auth-split-layout',
  imports: [PainelAcessibilidade, RouterLink, AuthCarousel],
  templateUrl: './auth-split-layout.html',
  styleUrl: './auth-split-layout.css',
})
export class AuthSplitLayout {
  private readonly mobile = inject(DOCUMENT).defaultView?.matchMedia('(max-width: 52rem)');
  protected readonly desktop = signal(this.mobile?.matches === false);
  protected readonly formularioEmUso = signal(false);

  constructor() {
    const atualizar = (evento: MediaQueryListEvent) => this.desktop.set(!evento.matches);
    this.mobile?.addEventListener('change', atualizar);
    inject(DestroyRef).onDestroy(() => this.mobile?.removeEventListener('change', atualizar));
  }

  protected atualizarFoco(destino: EventTarget | null): void {
    this.formularioEmUso.set(destino instanceof Element && !!destino.closest('form'));
  }
}
