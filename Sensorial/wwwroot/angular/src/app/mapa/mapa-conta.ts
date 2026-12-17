import { afterRenderEffect, Component, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { PainelAcessibilidade } from '../painel-acessibilidade';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService, PerfilUsuario, profiles, sensoryFields } from '../auth';
import { BarraIntensidade } from '../avaliacoes/barra-intensidade';
import { iniciais } from '../perfil-iniciais';
import { ESCALA } from '../avaliacoes/avaliacoes-dados';

@Component({
  selector: 'app-mapa-conta',
  imports: [RouterLink, NgTemplateOutlet, BarraIntensidade, PainelAcessibilidade],
  templateUrl: './mapa-conta.html',
  styleUrl: './mapa-conta.css',
  host: { '(document:click)': 'fecharFora($event)', '(keydown.escape)': 'esc($event)' },
})
export class MapaConta {
  protected readonly auth = inject(AuthService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modal = viewChild<ElementRef<HTMLDialogElement>>('modalConta');
  private requisicao?: Subscription;
  readonly aberto = signal(false);
  readonly mobile = input(false);
  readonly perfil = signal<PerfilUsuario | null>(null);
  readonly carregando = signal(false);
  readonly falha = signal(false);
  readonly sair = output<void>();
  protected readonly iniciais = iniciais;
  readonly campos = sensoryFields;
  private sessaoAberta: string | null = null;

  constructor() {
    effect(() => {
      const token = this.auth.token();
      if (token !== this.sessaoAberta || (!token && !this.mobile())) this.fechar();
    });
    afterRenderEffect({
      mixedReadWrite: () => {
        const dialogo = this.modal()?.nativeElement;
        if (this.aberto() && dialogo && !dialogo.open) {
          dialogo.showModal();
          dialogo.querySelector<HTMLElement>('#titulo-menu-conta')?.focus();
        }
      },
    });
    inject(DestroyRef).onDestroy(() => this.requisicao?.unsubscribe());
  }

  alternar(): void {
    const token = this.auth.token();
    if (!token && !this.mobile()) return;
    if (this.aberto()) {
      this.fechar(true);
      return;
    }
    this.sessaoAberta = token;
    this.aberto.set(true);
    this.carregar();
    if (!this.mobile()) requestAnimationFrame(() => this.host.querySelector<HTMLElement>('#titulo-menu-conta')?.focus());
  }

  carregar(): void {
    const token = this.auth.token();
    if (!token || !this.aberto() || this.carregando()) return;
    this.falha.set(false);
    this.carregando.set(true);
    this.requisicao = this.auth.profile().subscribe({
      next: perfil => {
        if (this.aberto() && this.auth.token() === token) this.perfil.set(perfil);
        this.carregando.set(false);
      },
      error: () => {
        if (this.aberto() && this.auth.token() === token) this.falha.set(true);
        this.carregando.set(false);
      },
    });
  }

  fechar(focar = false): void {
    this.modal()?.nativeElement.close();
    this.requisicao?.unsubscribe();
    this.requisicao = undefined;
    this.sessaoAberta = null;
    this.aberto.set(false);
    this.perfil.set(null);
    this.carregando.set(false);
    this.falha.set(false);
    if (focar) this.host.querySelector<HTMLButtonElement>(this.auth.token() ? '#abrir-conta' : '#opcoes-conta')?.focus();
  }

  fecharFora(evento: MouseEvent): void {
    if (this.aberto() && !evento.composedPath().includes(this.host)) this.fechar();
  }

  esc(evento: Event): void {
    if (!this.aberto()) return;
    evento.preventDefault();
    evento.stopPropagation();
    this.fechar(true);
  }

  rotuloPerfil(tipo: PerfilUsuario['tipoPerfil']): string {
    return tipo === 'NaoInformado' ? 'Não informado' : profiles.find(([valor]) => valor === tipo)?.[1] ?? 'Não informado';
  }

  intensidade(valor?: number | null): string {
    return valor != null && ESCALA[valor - 1] ? ESCALA[valor - 1] : 'Não informado';
  }
}
