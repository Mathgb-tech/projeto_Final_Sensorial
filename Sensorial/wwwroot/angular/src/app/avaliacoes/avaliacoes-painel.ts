import { HttpErrorResponse } from '@angular/common/http';
import {
  Component, DestroyRef, effect, ElementRef, inject, input, OnInit, output, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, finalize, map, of, Subject, switchMap, takeUntil, throwError } from 'rxjs';
import { AuthService } from '../auth';
import { intencaoAvaliar } from '../auth-destino';
import { LocaisApi } from '../mapa/locais-api';
import { AvaliacaoFormulario } from './avaliacao-formulario';
import { AvaliacoesApi } from './avaliacoes-api';
import {
  AvaliacaoPropria, AvaliacaoPublica, carregarMaisAvaliacoes, DadosAvaliacao, formularioDaAvaliacao,
  mensagemAvaliacao, PerfilSensorial,
} from './avaliacoes-dados';
import { Experiencia } from './experiencia';
import { PerfilSensorialPainel } from './perfil-sensorial';
import { RascunhoAvaliacao } from './rascunho-avaliacao';

type EstadoPropria = 'inicial' | 'carregando' | 'nova' | 'existente' | 'erro';
const ABAS = [
  { id: 'perfil-sensorial', rotulo: 'Perfil sensorial' },
  { id: 'experiencias', rotulo: 'Experiências' },
] as const;
type AbaDetalhe = typeof ABAS[number]['id'];

@Component({
  selector: 'app-avaliacoes',
  imports: [AvaliacaoFormulario, Experiencia, PerfilSensorialPainel],
  templateUrl: './avaliacoes-painel.html',
  styleUrl: './avaliacoes-painel.css',
})
export class AvaliacoesPainel implements OnInit {
  private readonly api = inject(AvaliacoesApi);
  private readonly locais = inject(LocaisApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly rascunho = inject(RascunhoAvaliacao);
  private readonly destroy = inject(DestroyRef);
  private readonly elemento: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly formulario = viewChild(AvaliacaoFormulario);
  private readonly pedidoPerfil = new Subject<boolean>();
  private readonly pedidoPagina = new Subject<number>();
  private readonly pararPrivado = new Subject<void>();
  private identidade = this.auth.identidade();
  private pagina = 0;
  private rascunhoRestaurado = false;

  readonly localId = input.required<number>();
  readonly totalAvaliacoes = input.required<number>();
  readonly retomar = input(false);
  readonly somentePerfil = input(false);
  readonly detalheReaproveitado = input(false);
  readonly abas = ABAS;
  readonly abaAtiva = signal<AbaDetalhe>('perfil-sensorial');
  readonly contagem = output<{ id: number; total: number }>();
  readonly avaliacaoAlterada = output<void>();
  readonly perfil = signal<PerfilSensorial | null>(null);
  readonly erroPerfil = signal('');
  readonly carregandoPerfil = signal(true);
  readonly experiencias = signal<AvaliacaoPublica[]>([]);
  readonly erroExperiencias = signal('');
  readonly carregandoExperiencias = signal(true);
  readonly mais = signal(false);
  readonly paginou = signal(false);
  readonly propria = signal<AvaliacaoPropria | null>(null);
  readonly estadoPropria = signal<EstadoPropria>('inicial');
  readonly aberta = signal(false);
  readonly dadosIniciais = signal<DadosAvaliacao | undefined>(undefined);
  readonly confirmandoExclusao = signal(false);
  readonly ocupacao = signal<'salvar' | 'excluir' | null>(null);
  readonly erroProprio = signal('');
  readonly detalhesValidacao = signal<string[]>([]);
  readonly sessaoExpirada = signal(false);
  readonly sucesso = signal('');
  readonly formatoContagem = new Intl.NumberFormat('pt-BR');

  constructor() {
    this.pedidoPerfil.pipe(
      switchMap(aposMutacao => this.api.perfil(this.localId()).pipe(
        map(perfil => ({ perfil, total: perfil.totalAvaliacoes, erro: '' })),
        catchError((erro: HttpErrorResponse) => {
          const falha = { perfil: null, total: null, erro: mensagemAvaliacao(erro.status) };
          return aposMutacao ? this.locais.detalhes(this.localId()).pipe(
            map(local => ({ ...falha, total: local.totalAvaliacoes })),
            catchError(() => of(falha)),
          ) : of(falha);
        }),
      )),
      takeUntilDestroyed(),
    ).subscribe(({ perfil, total, erro }) => {
      this.perfil.set(perfil);
      this.erroPerfil.set(erro);
      this.carregandoPerfil.set(false);
      if (total !== null && !this.somentePerfil()) this.contagem.emit({ id: this.localId(), total });
    });

    this.pedidoPagina.pipe(
      switchMap(pagina => this.api.listar(this.localId(), pagina).pipe(
        map(itens => ({ itens, pagina, erro: '' })),
        catchError((erro: HttpErrorResponse) => of({ itens: [], pagina, erro: mensagemAvaliacao(erro.status) })),
      )),
      takeUntilDestroyed(),
    ).subscribe(({ itens, pagina, erro }) => {
      this.carregandoExperiencias.set(false);
      this.erroExperiencias.set(erro);
      if (erro) return;
      this.pagina = pagina;
      this.mais.set(carregarMaisAvaliacoes(pagina, itens.length));
      const anteriores = pagina === 1 ? [] : this.experiencias();
      this.experiencias.set([...new Map([...anteriores, ...itens].map(item => [item.id, item])).values()]);
    });

    effect(() => {
      const identidade = this.auth.identidade();
      if (identidade === this.identidade) return;
      this.identidade = identidade;
      untracked(() => {
        this.pararPrivado.next();
        this.propria.set(null);
        this.estadoPropria.set('inicial');
        this.aberta.set(false);
        this.dadosIniciais.set(undefined);
        this.errar('');
        this.sessaoExpirada.set(false);
        this.confirmandoExclusao.set(false);
        this.sucesso.set('');
        if (!this.somentePerfil() && this.auth.token()) this.consultarPropria();
      });
    });
    effect(() => {
      if (!this.somentePerfil()) untracked(() => {
        this.carregarExperiencias(1);
        if (this.auth.token()) this.consultarPropria(this.retomar(), false, this.detalheReaproveitado());
      });
    });
  }

  ngOnInit(): void {
    if (this.retomar()) this.abaAtiva.set('experiencias');
    this.atualizarPerfil();
  }

  selecionarAba(aba: AbaDetalhe): void {
    if (this.abaAtiva() === aba) return;
    this.abaAtiva.set(aba);
    requestAnimationFrame(() => {
      const painel = this.elemento.nativeElement;
      const abas = painel.querySelector('[role="tablist"]')?.getBoundingClientRect();
      const conteudo = painel.querySelector<HTMLElement>('#painel-' + aba);
      if (abas && conteudo && !conteudo.hidden && conteudo.getBoundingClientRect().top < abas.bottom)
        conteudo.scrollIntoView({ block: 'start', inline: 'nearest' });
    });
  }

  navegarAbas(evento: KeyboardEvent): void {
    const abas = this.abas;
    let destino: AbaDetalhe;
    switch (evento.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        destino = this.abaAtiva() === abas[0].id ? abas[1].id : abas[0].id;
        break;
      case 'Home': destino = abas[0].id; break;
      case 'End': destino = abas[1].id; break;
      default: return;
    }
    evento.preventDefault();
    this.selecionarAba(destino);
    this.elemento.nativeElement.querySelector<HTMLElement>('#aba-' + destino)?.focus({ preventScroll: true });
  }

  atualizarPerfil(aposMutacao = false): void {
    this.carregandoPerfil.set(true);
    this.erroPerfil.set('');
    this.pedidoPerfil.next(aposMutacao);
  }

  carregarMais(): void {
    if (this.carregandoExperiencias() || (!this.mais() && !this.erroExperiencias())) return;
    this.carregarExperiencias(this.pagina + 1);
    this.paginou.set(true);
  }

  iniciar(): void {
    if (!this.auth.token()) {
      this.entrar();
      return;
    }
    if (this.estadoPropria() === 'nova' || this.estadoPropria() === 'existente') this.abrirFormulario();
    else this.consultarPropria(true);
  }

  entrar(): void {
    const dados = this.formulario()?.dadosLocais();
    if (dados) this.rascunho.guardar(this.localId(), this.propria()?.id ?? null, dados);
    void this.router.navigate(['/login'], { queryParams: intencaoAvaliar(this.localId()),
      state: { sessaoExpirada: this.sessaoExpirada() || !!this.auth.identidade() } });
  }

  alterada(): boolean {
    const formulario = this.formulario();
    return !!formulario && (formulario.form.dirty || this.rascunhoRestaurado);
  }

  confirmarDescarte(): boolean {
    return !this.alterada() || window.confirm('Descartar as alterações desta avaliação?');
  }

  fecharFormulario(): void {
    if (!this.confirmarDescarte()) return;
    this.aberta.set(false);
    this.dadosIniciais.set(undefined);
    this.errar('');
    this.focar('acao-avaliar');
  }

  pedirExclusao(): void {
    this.errar('');
    this.sucesso.set('');
    this.confirmandoExclusao.set(true);
    this.focar('cancelar-exclusao');
  }

  cancelarExclusao(): void {
    this.confirmandoExclusao.set(false);
    this.focar('pedir-exclusao');
  }

  salvar(dados: DadosAvaliacao): void {
    if (this.ocupacao()) return;
    const edicao = !!this.propria();
    if (!this.auth.token()) {
      this.falhaPrivada(401);
      return;
    }
    this.errar('');
    this.sucesso.set('');
    this.ocupacao.set('salvar');
    const pedido = edicao ? this.api.atualizar(this.localId(), dados) : this.api.cadastrar(this.localId(), dados);
    pedido.pipe(takeUntil(this.pararPrivado), takeUntilDestroyed(this.destroy),
      finalize(() => this.ocupacao.set(null))).subscribe({
      next: avaliacao => this.mutacaoConcluida(avaliacao, edicao ? 'Avaliação atualizada.' : 'Avaliação publicada.'),
      error: (erro: HttpErrorResponse) => {
        this.falhaPrivada(erro.status, erro);
        if (erro.status === 409) {
          this.aberta.set(false);
          this.consultarPropria(false, true);
        }
      },
    });
  }

  excluir(): void {
    if (!this.propria() || this.ocupacao()) return;
    if (!this.auth.token()) {
      this.falhaPrivada(401);
      return;
    }
    this.errar('');
    this.ocupacao.set('excluir');
    this.api.excluir(this.localId()).pipe(takeUntil(this.pararPrivado), takeUntilDestroyed(this.destroy),
      finalize(() => this.ocupacao.set(null))).subscribe({
      next: () => this.mutacaoConcluida(null, 'Avaliação e comentário excluídos.'),
      error: (erro: HttpErrorResponse) => this.falhaPrivada(erro.status, erro),
    });
  }

  private consultarPropria(abrir = false, manterErro = false, detalheReaproveitado = false): void {
    if (this.estadoPropria() === 'carregando') return;
    this.estadoPropria.set('carregando');
    if (!manterErro) this.errar('');
    this.api.propria(this.localId()).pipe(
      catchError((erro: HttpErrorResponse) => erro.status === 404
        ? (detalheReaproveitado ? of(null) : this.locais.detalhes(this.localId()).pipe(map(() => null)))
        : throwError(() => erro)),
      takeUntil(this.pararPrivado),
      takeUntilDestroyed(this.destroy),
    ).subscribe({
      next: avaliacao => {
        this.propria.set(avaliacao);
        this.estadoPropria.set(avaliacao ? 'existente' : 'nova');
        if (abrir) this.abrirFormulario(this.rascunho.recuperar(this.localId(), avaliacao?.id ?? null));
        if (manterErro) this.focar('acao-avaliar');
      },
      error: (erro: HttpErrorResponse) => {
        this.estadoPropria.set('erro');
        this.falhaPrivada(erro.status, erro);
      },
    });
  }

  private abrirFormulario(rascunho?: DadosAvaliacao): void {
    const avaliacao = this.propria();
    this.rascunhoRestaurado = !!rascunho;
    this.dadosIniciais.set(rascunho ?? (avaliacao ? formularioDaAvaliacao(avaliacao) : undefined));
    this.aberta.set(true);
    this.confirmandoExclusao.set(false);
    this.errar('');
    this.sucesso.set('');
    this.focar('titulo-formulario-avaliacao');
  }

  private mutacaoConcluida(avaliacao: AvaliacaoPropria | null, mensagem: string): void {
    this.propria.set(avaliacao);
    this.estadoPropria.set(avaliacao ? 'existente' : 'nova');
    this.dadosIniciais.set(undefined);
    this.aberta.set(false);
    this.confirmandoExclusao.set(false);
    this.sucesso.set(mensagem);
    this.avaliacaoAlterada.emit();
    this.atualizarPerfil(true);
    this.carregarExperiencias(1);
    this.focar('acao-avaliar');
  }

  private carregarExperiencias(pagina: number): void {
    this.carregandoExperiencias.set(true);
    this.erroExperiencias.set('');
    if (pagina === 1) {
      this.paginou.set(false);
      this.pagina = 0;
      this.mais.set(false);
      this.experiencias.set([]);
    }
    this.pedidoPagina.next(pagina);
  }

  private falhaPrivada(status: number, erro?: HttpErrorResponse): void {
    this.errar(mensagemAvaliacao(status));
    this.sessaoExpirada.set(status === 401);
    if (status === 400 && erro?.error) {
      const { errors, detail } = erro.error;
      const mensagens: unknown[] = errors && typeof errors === 'object' ? Object.values(errors).flat() : [detail];
      this.detalhesValidacao.set(mensagens.filter((m): m is string => typeof m === 'string' && !!m).slice(0, 6));
    }
    this.focar('erro-avaliacao');
  }

  private errar(mensagem: string): void {
    this.erroProprio.set(mensagem);
    this.detalhesValidacao.set([]);
  }

  private focar(id: string): void {
    requestAnimationFrame(() => this.elemento.nativeElement.querySelector<HTMLElement>('#' + id)?.focus());
  }
}
