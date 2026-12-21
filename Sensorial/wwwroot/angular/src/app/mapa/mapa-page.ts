import { distanciaEmMetros, OrigemProximidade, PosicaoGps, RaioProximidade } from './proximidade';
import { HttpErrorResponse } from '@angular/common/http';
import { KeyValuePipe, NgTemplateOutlet } from '@angular/common';
import { afterRenderEffect, Component, computed, DestroyRef, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, EMPTY, map, Observable, of, Subject, switchMap, timer } from 'rxjs';
import { AuthService } from '../auth';
import { AvaliacoesPainel } from '../avaliacoes/avaliacoes-painel';
import { DadosDetalhados } from '../avaliacoes/dados-detalhados';
import { intencaoDeAcesso, INTENCAO_CADASTRO, localDaIntencao } from '../auth-destino';
import { CadastroLocalPainel } from './cadastro-local';
import { RascunhoLocal } from './rascunho-local';
import { LocaisApi } from './locais-api';
import { CampoPesquisa, ContagensLocais, FiltroLocais, Limites, LocalResposta,
  MAX_PAGINAS, REGIAO_INICIAL, ResultadoLocais, TAMANHO_PAGINA, TAMANHO_PESQUISA, unicosPorId } from './locais-dados';
import { MapaCanvas } from './mapa-canvas';
import { MapaBusca, TIPOS_PESQUISA } from './mapa-busca';
import { MapaConta } from './mapa-conta';
import { MapaSheet, PosicaoPainel } from './mapa-sheet';
import { normalizarCep } from './cep';
import { protegerRecarga } from '../forms';
import { caracteristicas, indiceEstimado, LocalRecomendado, pendenciaRecomendacao } from './recomendacoes-dados';
import { apresentarCompatibilidade } from './compatibilidade-visual';
import { IndicadorCompatibilidade } from './indicador-compatibilidade';

interface Consulta {
  filtro: FiltroLocais;
  pagina: number;
  geografica: boolean;
  aoDigitar: boolean;
  sessao: string | null;
}

type Pesquisa = { campo: CampoPesquisa; texto: string };
type AvisoPersonalizacao = 'visitante' | 'sessao' | NonNullable<ReturnType<typeof pendenciaRecomendacao>>;
const AVISOS_PERSONALIZACAO: Record<AvisoPersonalizacao, string> = {
  visitante: 'Entre na sua conta para encontrar locais de acordo com suas sensibilidades.',
  sessao: 'Sua sessão expirou. Entre novamente para usar a personalização.',
  consentimento: 'Autorize o uso das suas sensibilidades em Meu perfil para personalizar os resultados.',
  sensibilidades: 'Informe pelo menos uma sensibilidade em Meu perfil para personalizar os resultados.',
};
type ResultadoConsulta = ResultadoLocais & { recomendacoes?: LocalRecomendado[] };
const PAUSA_DIGITACAO = 300;

@Component({
  imports: [MapaBusca, MapaConta, MapaCanvas, MapaSheet, CadastroLocalPainel, AvaliacoesPainel, DadosDetalhados,
    IndicadorCompatibilidade, RouterLink, NgTemplateOutlet, KeyValuePipe],
  templateUrl: './mapa-page.html',
  styleUrl: './mapa-page.css',
  host: {
    '(window:beforeunload)': 'antesDeRecarregar($event)',
    '(keydown.escape)': 'fecharPainelComEscape($event)',
    '(document:keydown.escape)': 'fecharPreviaComEscape($event)',
  },
})
export class MapaPage {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(LocaisApi);
  private readonly router = inject(Router);
  protected readonly rascunho = inject(RascunhoLocal);
  private readonly mapa = viewChild(MapaCanvas);
  private readonly painelCadastro = viewChild(CadastroLocalPainel);
  private readonly painelDetalhe = viewChild<ElementRef<HTMLElement>>('painelDetalhe');
  private readonly buscaMapa = viewChild('buscaMapa', { read: ElementRef<HTMLElement> });
  private readonly sheet = viewChild(MapaSheet);
  private readonly consultaMobile = window.matchMedia('(max-width: 50rem), (max-width: 58rem) and (max-height: 32rem)');
  readonly mobile = signal(this.consultaMobile.matches);
  readonly posicaoPainel = signal<PosicaoPainel>('recolhido');
  readonly alturaVisivel = signal<number | null>(null);
  readonly deslocamentoVisivel = signal(0);
  protected readonly alvoDaLista = signal<LocalResposta | null>(null);
  private readonly avaliacoes = viewChild(AvaliacoesPainel);
  readonly salvandoAvaliacao = computed(() => !!this.avaliacoes()?.ocupacao());
  private readonly consultas = new Subject<Consulta | null>();
  private readonly detalhes = new Subject<number | null>();
  private readonly consultaHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  readonly marcadorSobMouse = signal<number | null>(null);
  private temporizadorPrevia?: ReturnType<typeof setTimeout>;
  readonly previa = signal<LocalResposta | null>(null);
  readonly idDetalhe = computed(() => this.selecionado() ?? this.previa()?.id ?? null);
  readonly selecionadoDaPrevia = signal(false);
  private readonly resumoPromovido = signal<LocalResposta | null>(null);
  readonly dadosDetalhe = computed(() => this.local() ?? this.previa() ?? this.resumoPromovido());
  private limites = REGIAO_INICIAL;
  private pagina = 1;
  private ultimaConsulta?: Consulta;
  private contagens = new ContagensLocais();
  private tokenDemonstracao = this.auth.tokenDemonstracao();
  readonly retomarAvaliacao = signal<number | null>(null);

  readonly tipos = TIPOS_PESQUISA;
  readonly listaAberta = signal(false);
  readonly erroBusca = signal('');
  readonly texto = signal('');
  readonly campo = signal<CampoPesquisa>('nome');
  readonly categoria = signal('');
  readonly pesquisa = signal<Pesquisa | null>(null);
  readonly aguardandoCep = computed(() => {
    const pesquisa = this.pesquisa();
    return pesquisa?.campo === 'cep' && !normalizarCep(pesquisa.texto);
  });
  readonly locais = signal<LocalResposta[]>([]);
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly incompleto = signal(false);
  readonly maisDisponivel = signal(false);
  readonly paginou = signal(false);
  readonly selecionado = signal<number | null>(null);
  readonly resultadosAbertos = computed(() => this.listaAberta() && this.selecionado() === null && !this.cadastrando());
  readonly local = signal<LocalResposta | null>(null);
  readonly nomeSelecionado = computed(() => this.dadosDetalhe()?.nome ??
    this.locais().find(item => item.id === this.selecionado())?.nome ?? 'Detalhes do local');
  readonly erroDetalhe = signal('');
  readonly cadastrando = signal(false);
  readonly mapaDisponivel = signal(false);
  readonly sucessoCadastro = signal('');
  readonly escolhendoPosicao = computed(() => this.cadastrando() && this.rascunho.etapa() === 1);
  readonly tituloPainel = computed(() => this.cadastrando() ? 'Cadastrar local' :
    this.selecionado() !== null ? this.nomeSelecionado() :
      this.perto() ? 'Locais perto de mim' : this.pesquisa() ? 'Resultados da pesquisa' : 'Explorar locais da região');
  readonly resumoPainel = computed(() => {
    if (this.cadastrando()) return this.escolhendoPosicao() ? 'Selecione a posição no mapa' : 'Continue o cadastro';
    if (this.selecionado() !== null) {
      const local = this.local() ?? this.alvoDaLista();
      return [local?.categoria, local?.bairro ?? local?.endereco].filter(Boolean).join(' · ');
    }
    if (this.aguardandoCep()) return 'Digite os oito dígitos do CEP';
    if (this.carregando()) return 'Carregando locais…';
    if (this.erro()) return 'Busca indisponível. Expanda para tentar novamente.';
    if (this.pesquisa() || this.categoria()) {
      const total = this.locais().length;
      return total === 1 ? '1 local carregado' : `${total} locais carregados`;
    }
    return 'Expanda para ver a lista';
  });
  private readonly recemCadastrado = signal<LocalResposta | null>(null);
  private readonly sessaoRecomendacao = signal<string | null>(null);
  private readonly indices = signal(new Map<number, LocalRecomendado>());
  readonly personalizado = computed(() => {
    const sessao = this.sessaoRecomendacao();
    return sessao !== null && sessao === this.auth.token();
  });
  readonly avisoPersonalizacao = signal<AvisoPersonalizacao | null>(null);
  readonly mensagemPersonalizacao = computed(() => {
    const aviso = this.avisoPersonalizacao();
    return aviso ? AVISOS_PERSONALIZACAO[aviso] : '';
  });
  readonly recomendacoes = computed(() => this.personalizado() ? this.indices() : null);
  readonly indicadorCompatibilidade = computed(() => {
    const id = this.idDetalhe();
    const recomendado = id === null ? undefined : this.recomendacoes()?.get(id);
    return apresentarCompatibilidade(recomendado?.estado === 'CompatibilidadeCalculada' ? recomendado.compatibilidade : null);
  });
  readonly semDadosSuficientes = computed(() => {
    const itens = this.recomendacoes();
    return !!itens?.size && [...itens.values()].every(item => indiceEstimado(item) === null);
  });
  readonly rotulosSensoriais = caracteristicas;
  readonly indiceEstimado = indiceEstimado;

  protected readonly perto = signal(false);
  protected readonly raio = signal<RaioProximidade>(50);
  protected readonly origemProximidade = signal<OrigemProximidade | null>(null);
  protected readonly descricaoDistancia = (metros?: number | null) => metros == null ? '' :
    `${metros < 1 ? 'Menos de 1' : Math.round(metros)} m em linha reta${this.precisaoInsuficiente() ? ' (estimativa)' : ''}`;
  protected readonly distanciaDetalhe = computed(() =>
    this.descricaoDistancia(this.locais().find(item => item.id === this.idDetalhe())?.distanciaMetros));
  private ultimaOrigemEm = 0;
  private consultarAposDeslocamento?: ReturnType<typeof setTimeout>;
  private readonly precisaoDaOrigem = signal(0);
  protected readonly precisaoInsuficiente = computed(() =>
    this.perto() && Math.max(this.precisaoDaOrigem(), this.mapa()?.posicaoGps()?.precisao ?? 0) > this.raio());
  protected readonly avisoLocalizacaoAproximada =
    'Localização aproximada. Os resultados podem não corresponder à sua posição real.';

  readonly pontosMapa = computed(() => {
    const locais = this.locais();
    if (this.perto()) return locais;
    const alvo = this.alvoDaLista();
    const fixado = alvo ? this.local() ?? alvo : this.recemCadastrado() ?? (this.personalizado() ? this.local() : null);
    if (!fixado || fixado.id !== this.selecionado() || locais.some(local => local.id === fixado.id)) return locais;
    return [fixado, ...locais].slice(0, TAMANHO_PAGINA * MAX_PAGINAS);
  });

  constructor() {
    const viewport = window.visualViewport;
    const atualizarViewport = () => {
      this.alturaVisivel.set(viewport?.height ?? window.innerHeight);
      this.deslocamentoVisivel.set(viewport?.offsetTop ?? 0);
      this.mobile.set(this.consultaMobile.matches);
      if (this.mobile()) this.cancelarPrevia();
    };
    atualizarViewport();
    this.consultaMobile.addEventListener('change', atualizarViewport);
    const cancelarPrevia = () => this.cancelarPrevia();
    this.consultaHover.addEventListener('change', cancelarPrevia);
    viewport?.addEventListener('resize', atualizarViewport);
    viewport?.addEventListener('scroll', atualizarViewport);
    inject(DestroyRef).onDestroy(() => {
      this.consultaMobile.removeEventListener('change', atualizarViewport);
      clearTimeout(this.consultarAposDeslocamento);
      this.consultaHover.removeEventListener('change', cancelarPrevia);
      clearTimeout(this.temporizadorPrevia);
      viewport?.removeEventListener('resize', atualizarViewport);
      viewport?.removeEventListener('scroll', atualizarViewport);
    });
    effect(() => {
      if (this.cadastrando()) this.posicaoPainel.set(this.rascunho.etapa() === 1 ? 'intermediario' : 'expandido');
    });
    effect(() => {
      const sessao = this.sessaoRecomendacao();
      const atual = this.auth.token();
      const demonstracao = this.auth.tokenDemonstracao();
      const mudouDemonstracao = this.tokenDemonstracao !== demonstracao;
      this.tokenDemonstracao = demonstracao;
      untracked(() => {
        if (mudouDemonstracao) {
          this.contagens = new ContagensLocais();
          this.recemCadastrado.set(null);
          this.limparDetalhe();
        }
        if (sessao && sessao !== atual) this.voltarAoPublico(atual ? null : 'sessao');
        else if (mudouDemonstracao) this.reiniciarResultados();
      });
    });

    let ultimoAlvoMobile: number | null = null;
    let ultimoEnquadramento = '';
    afterRenderEffect({
      mixedReadWrite: () => {
        const mobile = this.mobile();
        const mapa = this.mapa();
        const busca = this.buscaMapa();
        if (mobile) {
          const posicao = this.posicaoPainel();
          const altura = this.alturaVisivel();
          const id = this.selecionado();
          const alvo = this.alvoDaLista() ?? this.locais().find(local => local.id === id) ?? this.local();
          const painel = this.sheet()?.elemento;
          if (id === null) {
            ultimoAlvoMobile = null;
            ultimoEnquadramento = '';
          }
          if (alvo && alvo.id === id && mapa?.pronto() && painel) {
            const enquadramento = `${id}:${posicao}:${altura}:${alvo.latitude}:${alvo.longitude}`;
            if (enquadramento === ultimoEnquadramento) return;
            const ajuste = ultimoAlvoMobile === id;
            ultimoEnquadramento = enquadramento;
            if (untracked(() => mapa.mostrarLocal(alvo, painel, busca?.nativeElement, ajuste, true))) ultimoAlvoMobile = id;
          }
          return;
        }
        ultimoAlvoMobile = null;
        ultimoEnquadramento = '';
        const alvo = this.alvoDaLista();
        const painel = this.painelDetalhe();
        if (alvo && mapa?.pronto() && painel)
          untracked(() => mapa.mostrarLocal(alvo, painel.nativeElement, busca?.nativeElement));
      },
    });

    this.consultas.pipe(
      switchMap(consulta => {
        if (consulta === null) return EMPTY;
        const revisao = this.contagens.iniciarConsulta();
        return this.executar(consulta).pipe(
          map(resultado => ({ consulta, resultado, revisao, falha: null })),
          catchError((falha: HttpErrorResponse) => of({ consulta, resultado: null, revisao, falha })),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(resposta => {
      const { consulta, resultado, falha } = resposta;
      if (consulta.sessao && consulta.sessao !== this.auth.token()) return;
      this.carregando.set(false);
      if (falha) {
        const aviso = consulta.sessao ? pendenciaRecomendacao(falha.status, falha.error?.codigo) : null;
        if (aviso) this.voltarAoPublico(aviso);
        else this.erro.set(mensagemApi(falha, consulta.filtro.cep !== undefined));
      }
      if (!resultado) return;
      this.pagina = consulta.pagina;
      const anteriores = this.pagina <= 1 ? [] : this.locais();
      const recebidos = resultado.locais.map(local => this.contagens.aplicar(local, resposta.revisao));
      this.locais.set(unicosPorId([...anteriores, ...recebidos], item => item.id));
      if (resultado.recomendacoes) {
        const indices = this.pagina <= 1 ? new Map<number, LocalRecomendado>() : new Map(this.indices());
        for (const item of resultado.recomendacoes) indices.set(item.local.id, item);
        this.indices.set(indices);
      }
      this.incompleto.set(consulta.geografica && resultado.incompleto);
      this.maisDisponivel.set(!consulta.geografica && resultado.incompleto && this.pagina < 10000);
    });

    this.detalhes.pipe(
      switchMap(id => {
        if (id === null) return EMPTY;
        const revisao = this.contagens.iniciarConsulta();
        return this.api.detalhes(id).pipe(
          map(local => ({ local: this.contagens.aplicar(local, revisao), erro: '' })),
          catchError(erro => of({ local: null, erro: erro.status === 404 ? 'Este local não está mais disponível.' : mensagemApi(erro) })),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(({ local, erro }) => {
      this.local.set(local);
      this.erroDetalhe.set(erro);
      if (this.selecionado() !== null) this.resumoPromovido.set(null);
      if (this.selecionado() !== null && !this.mobile() && local && local.id !== this.alvoDaLista()?.id && !this.locais().some(item => item.id === local.id))
        this.mapa()?.centralizar(local.latitude, local.longitude);
    });

    const query = inject(ActivatedRoute).snapshot.queryParamMap;
    if (query.get('acao') === INTENCAO_CADASTRO) this.iniciarCadastro();
    const avaliar = localDaIntencao(query.get('acao'), query.get('local'));
    if (avaliar !== null) {
      this.selecionar(avaliar);
      this.retomarAvaliacao.set(avaliar);
      void this.router.navigate(['/mapa'], { replaceUrl: true });
    }
    this.atualizar();
  }

  iniciarCadastro(): void {
    if (!this.podeTrocarPainel()) return;
    this.cancelarPrevia();
    if (!this.auth.token()) {
      void this.router.navigate(['/login'], { queryParams: { acao: INTENCAO_CADASTRO } });
      return;
    }

    this.limparDetalhe();
    this.rascunho.preparar();
    this.cadastrando.set(true);
    requestAnimationFrame(() => document.getElementById('titulo-cadastro-local')?.focus());
  }

  aoCarregarMapa(pronto: boolean): void {
    this.mapaDisponivel.set(pronto);
    const ponto = this.rascunho.ponto();
    if (pronto && this.cadastrando() && ponto) this.mapa()?.centralizar(ponto.latitude, ponto.longitude);
    else if (pronto && this.retomarAvaliacao() !== null && this.retomarAvaliacao() === this.selecionado()) {
      const local = this.local();
      if (local) this.mapa()?.centralizar(local.latitude, local.longitude);
    }
  }

  cancelarCadastro(focar = true): void {
    this.cadastrando.set(false);
    this.posicaoPainel.set(this.listaAberta() ? 'intermediario' : 'recolhido');
    this.rascunho.limpar();
    if (this.router.parseUrl(this.router.url).queryParams['acao'] === INTENCAO_CADASTRO)
      void this.router.navigate(['/mapa'], { replaceUrl: true });
    if (focar) this.focar('cadastrar-local');
  }

  usarLocalExistente(id: number): void {
    if (!this.confirmarDescarteCadastro()) return;
    this.cancelarCadastro(false);
    this.selecionar(id);
  }

  cadastroConcluido(local: LocalResposta): void {
    const tinhaFiltros = !!(this.pesquisa() || this.categoria());
    this.cancelarCadastro(false);
    this.pesquisa.set(null);
    this.categoria.set('');
    this.texto.set('');
    this.locais.set([]);
    this.detalhes.next(null);
    this.erroDetalhe.set('');
    this.recemCadastrado.set(local);
    this.selecionado.set(local.id);
    this.posicaoPainel.set('intermediario');
    this.local.set(local);
    this.sucessoCadastro.set(tinhaFiltros
      ? 'Local cadastrado. A busca e os filtros foram limpos para exibi-lo no mapa.'
      : 'Local cadastrado com sucesso.');
    if (!this.mobile()) this.mapa()?.centralizar(local.latitude, local.longitude);
    this.atualizar();
    requestAnimationFrame(() => document.getElementById('titulo-detalhe')?.focus());
  }

  editarBusca(entrada: HTMLInputElement): void {
    if (this.pesquisarAoDigitar(this.termoDeBusca(this.campo(), entrada.value))) this.texto.set(entrada.value);
    else entrada.value = this.texto();
  }

  editarCampo(campo: CampoPesquisa): void {
    if (this.pesquisarAoDigitar(this.termoDeBusca(campo, this.texto()))) this.campo.set(campo);
  }

  buscar(): void {
    const pesquisa = this.termoDeBusca();
    if (pesquisa?.campo === 'cep' && !normalizarCep(pesquisa.texto)) {
      this.erroBusca.set('Informe um CEP com oito dígitos.');
      this.focar('busca-local');
      return;
    }
    this.erroBusca.set('');
    this.pesquisar(pesquisa);
  }

  limpar(): void {
    if (!this.pesquisar(null)) return;
    this.texto.set('');
    this.erroBusca.set('');
    this.focar('busca-local');
  }

  focarPrimeiroResultado(evento: Event): void {
    this.cancelarPrevia();
    const primeiro = this.locais()[0];
    if (!this.resultadosAbertos() || !primeiro) return;
    evento.preventDefault();
    if (this.mobile() && this.posicaoPainel() === 'recolhido') this.mudarPosicaoPainel('intermediario');
    this.focar('resultado-' + primeiro.id);
  }

  private termoDeBusca(campo = this.campo(), texto = this.texto()): Pesquisa | null {
    const termo = texto.trim();
    if (!termo) return null;
    return { campo, texto: campo === 'cep' ? normalizarCep(termo) ?? termo : termo };
  }

  private pesquisarAoDigitar(nova: Pesquisa | null): boolean {
    const atual = this.pesquisa();
    if (nova?.campo !== atual?.campo || nova?.texto !== atual?.texto) {
      if (!this.pesquisar(nova, true)) return false;
    }
    this.erroBusca.set('');
    return true;
  }

  private pesquisar(pesquisa: Pesquisa | null, aoDigitar = false): boolean {
    if (!this.podeTrocarPainel()) return false;
    if (!this.listaAberta() || this.selecionado() !== null || (!this.pesquisa() && pesquisa))
      this.posicaoPainel.set('intermediario');
    this.pesquisa.set(pesquisa);
    this.limparDetalhe();
    this.locais.set([]);
    this.incompleto.set(false);
    this.listaAberta.set(true);
    this.sheet()?.inicioConteudo();
    this.atualizar(1, aoDigitar);
    if (pesquisa && !aoDigitar && !this.mobile()) this.focar('titulo-resultados');
    return true;
  }

  filtrar(categoria: string): void {
    if (!this.podeTrocarPainel()) return;
    this.categoria.set(this.categoria() === categoria ? '' : categoria);
    if (this.mobile() && (!this.listaAberta() || this.selecionado() !== null)) this.mudarPosicaoPainel('intermediario');
    this.limparDetalhe();
    this.locais.set([]);
    this.incompleto.set(false);
    this.atualizar();
  }

  alternarPersonalizacao(): void {
    const sessao = this.auth.token();
    if (!sessao) {
      this.avisoPersonalizacao.set('visitante');
      if (this.selecionado() === null) this.abrirLista();
      else this.focar('aviso-personalizacao');
      return;
    }
    if (!this.podeTrocarPainel() || !this.confirmarDescarteCadastro()) return;
    if (this.cadastrando()) this.cancelarCadastro(false);
    this.limparDetalhe();
    if (this.personalizado()) {
      this.voltarAoPublico(null);
      return;
    }
    this.avisoPersonalizacao.set(null);
    this.sessaoRecomendacao.set(sessao);
    this.reiniciarResultados();
    this.abrirLista();
  }

  private voltarAoPublico(aviso: AvisoPersonalizacao | null): void {
    this.sessaoRecomendacao.set(null);
    this.indices.set(new Map());
    this.avisoPersonalizacao.set(aviso);
    this.reiniciarResultados();
    if (aviso && this.mobile() && this.listaAberta() && this.posicaoPainel() === 'recolhido')
      this.posicaoPainel.set('intermediario');
    if (aviso && !this.listaAberta() && !this.cadastrando() && this.selecionado() === null) {
      if (document.activeElement?.id === 'abrir-resultados') this.abrirLista();
      else {
        this.posicaoPainel.set('intermediario');
        this.listaAberta.set(true);
      }
    }
  }

  private reiniciarResultados(): void {
    this.locais.set([]);
    this.incompleto.set(false);
    this.atualizar();
  }

  dispensarAviso(): void {
    this.avisoPersonalizacao.set(null);
    if (this.mobile() && this.posicaoPainel() === 'expandido') this.posicaoPainel.set('intermediario');
    this.focar('personalizar-mapa');
  }

  abrirLista(): void {
    this.listaAberta.set(true);
    if (this.posicaoPainel() === 'recolhido') this.posicaoPainel.set('intermediario');
    this.focar('titulo-resultados');
  }

  fecharLista(): void {
    this.listaAberta.set(false);
    this.posicaoPainel.set('recolhido');
    this.focar(this.mobile() ? 'alca-painel' : 'abrir-resultados');
  }

  mudarPosicaoPainel(posicao: PosicaoPainel): void {
    this.posicaoPainel.set(posicao);
    if (posicao === 'recolhido') this.sheet()?.focarAlca();
    else if (!this.cadastrando() && this.selecionado() === null) this.listaAberta.set(true);
  }

  alternarProximidade(): void {
    if (this.perto()) {
      this.desativarProximidade();
      return;
    }
    this.perto.set(true);
    this.listaAberta.set(true);
    if (this.posicaoPainel() === 'recolhido') this.posicaoPainel.set('intermediario');
    const mapa = this.mapa();
    const posicao = mapa?.posicaoGps() ?? null;
    this.aplicarOrigem(posicao);
    if (!posicao) mapa?.acompanhar(this.selecionado() === null);
  }

  desativarProximidade(): void {
    if (!this.perto()) return;
    this.perto.set(false);
    this.aplicarOrigem(null);
  }

  alterarRaio(raio: RaioProximidade): void {
    this.raio.set(raio);
    this.aplicarOrigem(this.mapa()?.posicaoGps() ?? null);
  }

  atualizarProximidade(posicao: PosicaoGps | null): void {
    if (!this.perto()) return;
    const origem = this.origemProximidade();
    if (!posicao) {
      if (origem) this.aplicarOrigem(null);
      return;
    }
    if (origem) {
      if (distanciaEmMetros(origem, posicao) < Math.max(15, origem.raioMetros / 4, posicao.precisao)) return;
      const espera = 10_000 - (Date.now() - this.ultimaOrigemEm);
      if (espera > 0) {
        clearTimeout(this.consultarAposDeslocamento);
        this.consultarAposDeslocamento = setTimeout(
          () => this.atualizarProximidade(this.mapa()?.posicaoGps() ?? null), espera);
        return;
      }
    }
    this.aplicarOrigem(posicao);
  }

  private aplicarOrigem(posicao: PosicaoGps | null): void {
    clearTimeout(this.consultarAposDeslocamento);
    const raioMetros = this.raio();
    this.precisaoDaOrigem.set(posicao?.precisao ?? 0);
    this.origemProximidade.set(posicao
      ? { latitude: posicao.latitude, longitude: posicao.longitude, raioMetros } : null);
    this.ultimaOrigemEm = Date.now();
    this.reiniciarResultados();
  }

  moverMapa(): void {
    this.cancelarPrevia();
    if (this.pesquisa() || this.perto()) return;
    this.indices.set(new Map());
    this.consultas.next(null);
    this.carregando.set(true);
  }

  atualizarLimites(limites: Limites): void {
    this.limites = limites;
    if (!this.pesquisa() && !this.perto()) this.atualizar();
  }

  mais(): void {
    if (!this.maisDisponivel() || this.carregando() || this.erro()) return;
    this.paginou.set(true);
    this.atualizar(this.pagina + 1);
  }

  tentarNovamente(): void {
    if (this.ultimaConsulta) this.consultar(this.ultimaConsulta);
  }

  apontarMarcador(id: number | null): void {
    if (id === this.marcadorSobMouse()) return;
    this.marcadorSobMouse.set(id);
    clearTimeout(this.temporizadorPrevia);
    if (id === null) {
      if (this.previa()) this.temporizadorPrevia = setTimeout(() => this.cancelarPrevia(), 250);
      return;
    }
    if (!this.podeMostrarPrevia() || id === this.previa()?.id) return;
    this.temporizadorPrevia = setTimeout(() => {
      if (!this.podeMostrarPrevia()) return;
      const local = this.locais().find(item => item.id === id);
      if (!local) return;
      this.local.set(null);
      this.erroDetalhe.set('');
      this.previa.set(local);
      this.detalhes.next(id);
    }, 350);
  }

  manterPrevia(): void {
    if (this.previa()) clearTimeout(this.temporizadorPrevia);
  }

  sairDaPrevia(foco?: FocusEvent): void {
    if (!this.previa()) return;
    const painel = this.painelDetalhe()?.nativeElement;
    const destino = foco ? foco.relatedTarget : document.activeElement;
    if (destino instanceof Node && painel?.contains(destino)) return;
    this.marcadorSobMouse.set(null);
    clearTimeout(this.temporizadorPrevia);
    this.temporizadorPrevia = setTimeout(() => this.cancelarPrevia(), 250);
  }

  cancelarPrevia(): void {
    clearTimeout(this.temporizadorPrevia);
    this.marcadorSobMouse.set(null);
    if (!untracked(this.previa)) return;
    this.previa.set(null);
    this.detalhes.next(null);
    this.local.set(null);
    this.erroDetalhe.set('');
  }

  private podeMostrarPrevia(): boolean {
    return !this.mobile() && this.consultaHover.matches && !this.cadastrando()
      && this.selecionado() === null && !document.querySelector('#menu-conta, dialog[open]')
      && !document.activeElement?.matches('.map-panel-results :is(button, a, input, select, textarea)');
  }

  selecionar(id: number, resultado?: LocalResposta): void {
    if (this.salvandoAvaliacao()) return;
    if (this.selecionado() === id && this.local()) {
      if (this.posicaoPainel() === 'recolhido') this.posicaoPainel.set('intermediario');
      if (resultado) this.alvoDaLista.set({ ...resultado });
      this.focar('titulo-detalhe');
      return;
    }
    if (!this.podeTrocarPainel()) return;
    const promover = this.previa()?.id === id;
    this.selecionadoDaPrevia.set(promover);
    if (promover) {
      this.resumoPromovido.set(this.previa());
      clearTimeout(this.temporizadorPrevia);
      this.marcadorSobMouse.set(null);
      this.previa.set(null);
    } else {
      this.resumoPromovido.set(null);
      this.cancelarPrevia();
    }
    this.retomarAvaliacao.set(null);
    this.selecionado.set(id);
    this.posicaoPainel.set('intermediario');
    this.sheet()?.inicioConteudo();
    this.alvoDaLista.set(resultado ?? null);
    if (!promover || this.erroDetalhe()) this.carregarDetalhe();
    requestAnimationFrame(() => document.getElementById('titulo-detalhe')?.focus());
  }

  carregarDetalhe(): void {
    const id = this.selecionado();
    if (id === null) return;
    this.local.set(null);
    this.erroDetalhe.set('');
    this.detalhes.next(id);
  }

  atualizarContagem({ id, total }: { id: number; total: number }): void {
    this.contagens.registrar(id, total);
    const atualizar = (local: LocalResposta): LocalResposta => local.id === id && local.totalAvaliacoes !== total
      ? { ...local, totalAvaliacoes: total } : local;
    this.locais.update(locais => locais.some(local => local.id === id && local.totalAvaliacoes !== total) ? locais.map(atualizar) : locais);
    this.local.update(local => local ? atualizar(local) : null);
    this.recemCadastrado.update(local => local ? atualizar(local) : null);
  }

  atualizarRecomendacoes(): void {
    if (this.personalizado()) this.atualizar();
  }

  fecharDetalhe(voltar = false): void {
    if (!this.podeTrocarPainel()) return;
    const id = this.selecionado();
    this.limparDetalhe();
    this.listaAberta.set(voltar);
    this.posicaoPainel.set(voltar ? 'intermediario' : 'recolhido');
    if (voltar) {
      requestAnimationFrame(() =>
        (document.getElementById('resultado-' + id) ?? document.getElementById('titulo-resultados'))?.focus());
    } else {
      this.focar(this.mobile() ? 'alca-painel' : 'abrir-resultados');
    }
  }

  sair(): void {
    if (!this.podeTrocarPainel() || !this.confirmarDescarteCadastro()) return;
    if (this.cadastrando()) this.cancelarCadastro(false);
    else this.rascunho.limpar();
    this.limparDetalhe();
    this.listaAberta.set(false);
    this.posicaoPainel.set('recolhido');
    this.auth.logout();
    if (this.sessaoRecomendacao()) this.voltarAoPublico(null);
    else this.avisoPersonalizacao.set(null);
    this.focar(this.mobile() ? 'opcoes-conta' : 'entrar-mapa');
  }

  podeSair(destino: string): boolean {
    const rota = this.router.parseUrl(destino);
    const caminho = rota.root.children['primary']?.segments.map(segmento => segmento.path).join('/');
    // Os fluxos de reautenticação preservam seus próprios rascunhos em memória.
    if (caminho === 'login' && intencaoDeAcesso(rota.queryParams['acao'] ?? null, rota.queryParams['local'] ?? null))
      return true;
    return this.podeTrocarPainel() && this.confirmarDescarteCadastro();
  }

  antesDeRecarregar(evento: BeforeUnloadEvent): void {
    protegerRecarga(evento, this.cadastroAlterado() || !!this.painelCadastro()?.ocupacao()
      || this.salvandoAvaliacao() || !!this.avaliacoes()?.alterada());
  }

  fecharPreviaComEscape(evento: Event): void {
    if (!evento.defaultPrevented && this.previa()) {
      evento.preventDefault();
      this.cancelarPrevia();
    }
  }

  fecharPainelComEscape(evento: Event): void {
    if (this.previa()) return;
    if (evento.defaultPrevented || !(evento.target instanceof Element)
      || evento.target instanceof HTMLSelectElement || !evento.target.closest('.map-panel')) return;
    if (this.cadastrando()) {
      if (this.confirmarDescarteCadastro()) this.cancelarCadastro();
    } else if (this.selecionado() !== null) this.fecharDetalhe();
    else if (this.listaAberta()) this.fecharLista();
  }

  confirmarDescarteCadastro(): boolean {
    return !this.painelCadastro()?.ocupacao()
      && (!this.cadastroAlterado() || window.confirm('Descartar a localização e os dados do novo local?'));
  }

  private cadastroAlterado(): boolean {
    return this.cadastrando() && (!!this.rascunho.ponto() || Object.values(this.rascunho.dados).some(Boolean));
  }

  private limparDetalhe(): void {
    this.selecionadoDaPrevia.set(false);
    this.cancelarPrevia();
    this.resumoPromovido.set(null);
    this.alvoDaLista.set(null);
    this.retomarAvaliacao.set(null);
    this.detalhes.next(null);
    this.selecionado.set(null);
    this.local.set(null);
    this.erroDetalhe.set('');
    this.sucessoCadastro.set('');
  }

  private podeTrocarPainel(): boolean {
    return !this.salvandoAvaliacao() && (this.avaliacoes()?.confirmarDescarte() ?? true);
  }

  private focar(id: string): void {
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  }

  private atualizar(pagina = 1, aoDigitar = false): void {
    if (pagina === 1) this.paginou.set(false);
    if (this.aguardandoCep() || (this.perto() && !this.origemProximidade())) {
      this.consultas.next(null);
      this.ultimaConsulta = undefined;
      this.carregando.set(false);
      this.erro.set('');
      this.maisDisponivel.set(false);
      this.indices.set(new Map());
      this.cancelarPrevia();
      return;
    }
    const pesquisa = this.pesquisa();
    const categoria = this.categoria();
    const origem = this.origemProximidade();
    const filtro: FiltroLocais = origem ? { ...origem } : pesquisa ? {} : { ...this.limites };
    if (pesquisa) filtro[pesquisa.campo] = pesquisa.texto;
    if (categoria) filtro.categoria = categoria;
    this.consultar({ filtro, pagina, geografica: !pesquisa && !origem, aoDigitar,
      sessao: this.personalizado() ? this.sessaoRecomendacao() : null });
  }

  private consultar(consulta: Consulta): void {
    this.cancelarPrevia();
    this.ultimaConsulta = consulta;
    this.carregando.set(true);
    this.erro.set('');
    if (consulta.pagina <= 1) {
      this.maisDisponivel.set(false);
      this.indices.set(new Map());
      if (!consulta.geografica) this.locais.set([]);
    }
    this.consultas.next(consulta);
  }

  private executar(consulta: Consulta): Observable<ResultadoConsulta> {
    const { filtro, sessao } = consulta;
    if (sessao) {
      const busca = () => (consulta.geografica
        ? this.api.regiaoRecomendada(filtro, sessao)
        : this.api.paginaRecomendada(filtro, consulta.pagina, TAMANHO_PESQUISA, sessao).pipe(
          map(locais => ({ locais, incompleto: locais.length === TAMANHO_PESQUISA })),
        )).pipe(map(({ locais, incompleto }) => ({
          locais: locais.map(item => item.local), recomendacoes: locais, incompleto,
        })));
      return consulta.geografica || consulta.aoDigitar ? timer(PAUSA_DIGITACAO).pipe(switchMap(busca)) : busca();
    }
    if (consulta.geografica)
      return timer(PAUSA_DIGITACAO).pipe(switchMap(() => this.api.regiao(filtro)));
    const buscarPagina = () => this.api.pagina(consulta.filtro, consulta.pagina, TAMANHO_PESQUISA).pipe(
      map(locais => ({ locais, incompleto: locais.length === TAMANHO_PESQUISA })),
    );
    return consulta.aoDigitar ? timer(PAUSA_DIGITACAO).pipe(switchMap(buscarPagina)) : buscarPagina();
  }
}

function mensagemApi(erro: HttpErrorResponse, cep = false): string {
  if (erro.status === 0) return 'Não foi possível conectar à API. Confira sua conexão e tente novamente.';
  if (erro.status === 400) return cep ? 'Revise o CEP. Use oito dígitos.' : 'Confira os dados informados e tente novamente.';
  return 'A API está temporariamente indisponível. O serviço pode levar alguns segundos para iniciar.';
}
