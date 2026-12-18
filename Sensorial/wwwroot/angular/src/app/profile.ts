import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize, Observable } from 'rxjs';
import { AuthService, PerfilUsuario, ProfileType, profiles, requestError, sensitiveProfile, sensoryFields } from './auth';
import { ESCALA } from './avaliacoes/avaliacoes-dados';
import { PainelAcessibilidade } from './painel-acessibilidade';
import { iniciais } from './perfil-iniciais';
import { focusFirstError, protegerRecarga } from './forms';

const SECOES = [
  { id: 'conta', rotulo: 'Minha conta', icone: 'user' },
  { id: 'sensorial', rotulo: 'Perfil sensorial', icone: 'sliders' },
  { id: 'privacidade', rotulo: 'Privacidade', icone: 'shield' },
] as const;
type Secao = typeof SECOES[number]['id'];

type Operacao = 'carregar' | 'conta' | 'sensibilidades' | 'consentimento';

@Component({
  imports: [DatePipe, NgTemplateOutlet, ReactiveFormsModule, RouterLink, PainelAcessibilidade],
  templateUrl: './profile.html',
  styleUrls: ['./profile.css', './seletores-sensoriais.css'],
  host: { '(window:beforeunload)': 'antesDeRecarregar($event)' },
})
export class ProfilePage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly perfil = signal<PerfilUsuario | null>(null);
  readonly pendente = signal<Operacao | null>(null);
  readonly erro = signal<{ operacao: Operacao; texto: string } | null>(null);
  readonly aviso = signal('');
  readonly confirmarRetirada = signal(false);
  readonly profiles = profiles;
  readonly campos = sensoryFields;
  readonly escala = ESCALA;
  readonly sensivel = sensitiveProfile;
  protected readonly secoes = SECOES;
  protected readonly secao = signal<Secao | null>(null);
  protected readonly secaoAtual = computed(() => this.secao() ?? 'conta');
  protected readonly iniciais = iniciais;
  readonly duplicado = signal(false);

  readonly conta = this.fb.group({
    nome: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(150)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    tipoPerfil: this.fb.control<ProfileType>('NaoInformado'),
    nivelSuporte: new FormControl<number | null>(null),
  });
  readonly sensibilidades = this.fb.group({
    ruido: new FormControl<number | null>(null),
    iluminacao: new FormControl<number | null>(null),
    aglomeracao: new FormControl<number | null>(null),
    odores: new FormControl<number | null>(null),
    luzesPiscantes: new FormControl<number | null>(null),
  });

  constructor() {
    this.conta.controls.email.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.duplicado.set(false));
    this.conta.controls.tipoPerfil.valueChanges.pipe(takeUntilDestroyed()).subscribe(tipo => {
      if (tipo !== 'Autista') this.conta.controls.nivelSuporte.setValue(null);
    });
    this.carregar();
  }

  carregar(): void {
    this.executar('carregar', this.auth.profile());
  }

  salvarConta(): void {
    if (this.conta.invalid) {
      this.conta.markAllAsTouched();
      focusFirstError();
      return;
    }
    const { nome, email, tipoPerfil, nivelSuporte } = this.conta.getRawValue();
    this.executar('conta', this.auth.atualizarPerfil({
      nome: nome.trim(), email: email.trim(), tipoPerfil, nivelSuporte: tipoPerfil === 'Autista' ? nivelSuporte : null,
    }), 'Dados da conta atualizados.');
  }

  salvarSensibilidades(): void {
    if (!this.perfil()?.consentimentoPerfilEm) return;
    this.executar('sensibilidades', this.auth.atualizarSensibilidades(this.sensibilidades.getRawValue()),
      'Sensibilidades atualizadas.');
  }

  protected abrirSecao(secao: Secao | null): void {
    if (secao === this.secao() || !this.podeSair()) return;
    if (secao === null) window.scrollTo(0, 0);

    const perfil = this.perfil();
    if (perfil && this.alterado()) {
      this.conta.reset(perfil);
      this.sensibilidades.reset(perfil.sensibilidades ?? {});
    }
    this.confirmarRetirada.set(false);
    this.erro.set(null);
    this.aviso.set('');
    this.secao.set(secao);
    this.focar(secao === null ? 'titulo-perfil' : 'titulo-' + secao);
  }

  prepararRetirada(): void {
    this.confirmarRetirada.set(true);
    this.focar('cancelar-retirada');
  }

  cancelarRetirada(): void {
    this.confirmarRetirada.set(false);
    this.focar('retirar-consentimento');
  }

  alterarConsentimento(aceito: boolean): void {
    if (!aceito && !this.confirmarRetirada()) return;
    this.executar('consentimento', this.auth.atualizarConsentimento(aceito),
      aceito ? 'Consentimento registrado.' : 'Consentimento retirado. Seus dados sensíveis foram removidos.',
      () => {
        this.confirmarRetirada.set(false);
        this.focar('titulo-privacidade');
      });
  }

  podeSair(): boolean {
    if (!this.auth.token()) return true;
    return !this.pendente() && (!this.alterado() || window.confirm('Descartar as alterações do perfil?'));
  }

  antesDeRecarregar(evento: BeforeUnloadEvent): void {
    protegerRecarga(evento, this.alterado() || !!this.pendente());
  }

  logout(): void {
    if (!this.podeSair()) return;
    this.auth.logout();
    void this.router.navigate(['/mapa']);
  }

  private alterado(): boolean {
    return this.conta.dirty || this.sensibilidades.dirty;
  }

  private executar(operacao: Operacao, requisicao: Observable<PerfilUsuario>, aviso = '', concluido?: () => void): void {
    if (this.pendente() || !this.auth.token()) return;
    this.pendente.set(operacao);
    this.erro.set(null);
    this.aviso.set('');
    requisicao.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.pendente.set(null))).subscribe({
      next: perfil => {
        this.perfil.set(perfil);
        if (operacao === 'carregar' || operacao === 'conta') this.conta.reset(perfil);
        if (operacao === 'carregar' || operacao === 'sensibilidades') this.sensibilidades.reset(perfil.sensibilidades ?? {});
        if (operacao === 'consentimento' && !perfil.consentimentoPerfilEm) {
          const { tipoPerfil, nivelSuporte } = this.conta.controls;
          if (sensitiveProfile(tipoPerfil.value)) tipoPerfil.reset(perfil.tipoPerfil);
          nivelSuporte.reset(null);
          if (!this.conta.controls.nome.dirty && !this.conta.controls.email.dirty && !tipoPerfil.dirty)
            this.conta.markAsPristine();
          this.sensibilidades.reset();
        }
        this.aviso.set(aviso);
        concluido?.();
      },
      error: erro => {
        if (!this.auth.token()) return;
        if (operacao === 'conta' && erro.status === 409) {
          this.duplicado.set(true);
          focusFirstError();
          return;
        }
        this.erro.set({ operacao, texto: erro.status === 403
          ? 'Registre o consentimento antes de informar dados sensíveis.'
          : requestError(erro) });
      },
    });
  }

  private focar(id: string): void {
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  }
}
