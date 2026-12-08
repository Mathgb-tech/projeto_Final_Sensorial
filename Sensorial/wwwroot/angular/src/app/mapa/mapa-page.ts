import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, EMPTY, map, Observable, of, Subject, switchMap, timer } from 'rxjs';
import { AuthService } from '../auth';
import { LocaisApi } from './locais-api';
import { CampoPesquisa, CATEGORIAS, FiltroLocais, Limites, LocalResposta,
  REGIAO_INICIAL, ResultadoLocais, TAMANHO_PESQUISA, unicosPorId } from './locais-dados';
import { MapaCanvas } from './mapa-canvas';

interface Consulta {
  filtro: FiltroLocais;
  pagina: number;
  geografica: boolean;
}

@Component({
  imports: [FormsModule, RouterLink, MapaCanvas],
  templateUrl: './mapa-page.html',
  styleUrl: './mapa-page.css',
})
export class MapaPage {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(LocaisApi);
  private readonly mapa = viewChild(MapaCanvas);
  private readonly consultas = new Subject<Consulta | null>();
  private readonly detalhes = new Subject<number | null>();
  private limites = REGIAO_INICIAL;
  private pagina = 1;
  private ultimaConsulta?: Consulta;

  readonly categorias = CATEGORIAS;
  readonly texto = signal('');
  readonly campo = signal<CampoPesquisa>('nome');
  readonly categoria = signal('');
  readonly pesquisa = signal<{ campo: CampoPesquisa; texto: string } | null>(null);
  readonly locais = signal<LocalResposta[]>([]);
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly incompleto = signal(false);
  readonly maisDisponivel = signal(false);
  readonly selecionado = signal<number | null>(null);
  readonly local = signal<LocalResposta | null>(null);
  readonly erroDetalhe = signal('');

  constructor() {
    this.consultas.pipe(
      switchMap(consulta => consulta === null ? EMPTY : this.executar(consulta).pipe(
        map(resultado => ({ consulta, resultado, erro: '' })),
        catchError(erro => of({ consulta, resultado: null, erro: mensagemApi(erro) })),
      )),
      takeUntilDestroyed(),
    ).subscribe(resposta => {
      this.carregando.set(false);
      this.erro.set(resposta.erro);
      const resultado = resposta.resultado;
      if (!resultado) return;
      this.pagina = resposta.consulta.pagina;
      const anteriores = this.pagina <= 1 ? [] : this.locais();
      this.locais.set(unicosPorId([...anteriores, ...resultado.locais]));
      this.incompleto.set(resposta.consulta.geografica && resultado.incompleto);
      this.maisDisponivel.set(!resposta.consulta.geografica && resultado.incompleto && this.pagina < 10000);
    });

    this.detalhes.pipe(
      switchMap(id => id === null ? EMPTY : this.api.detalhes(id).pipe(
        map(local => ({ local, erro: '' })),
        catchError(erro => of({ local: null, erro: erro.status === 404 ? 'Este local não está mais disponível.' : mensagemApi(erro) })),
      )),
      takeUntilDestroyed(),
    ).subscribe(({ local, erro }) => {
      this.local.set(local);
      this.erroDetalhe.set(erro);
    });

    this.atualizar();
  }

  buscar(): void {
    const texto = this.texto().trim();
    this.pesquisa.set(texto ? { texto, campo: this.campo() } : null);
    this.fecharDetalhe(false);
    this.locais.set([]);
    this.incompleto.set(false);
    this.atualizar();
  }

  limpar(): void {
    this.texto.set('');
    this.buscar();
    requestAnimationFrame(() => document.getElementById('busca-local')?.focus());
  }

  filtrar(categoria: string): void {
    this.categoria.set(categoria);
    this.fecharDetalhe(false);
    this.locais.set([]);
    this.incompleto.set(false);
    this.atualizar();
  }

  moverMapa(): void {
    if (this.pesquisa()) return;
    this.consultas.next(null);
    this.carregando.set(true);
  }

  atualizarLimites(limites: Limites): void {
    this.limites = limites;
    if (!this.pesquisa()) this.atualizar();
  }

  mais(): void {
    if (this.maisDisponivel() && !this.carregando()) this.atualizar(this.pagina + 1);
  }

  tentarNovamente(): void {
    if (this.ultimaConsulta) this.consultar(this.ultimaConsulta);
  }

  selecionar(id: number): void {
    this.selecionado.set(id);
    const item = this.locais().find(local => local.id === id);
    if (item) this.mapa()?.centralizar(item.latitude, item.longitude);
    this.carregarDetalhe();
    requestAnimationFrame(() => document.getElementById('titulo-detalhe')?.focus());
  }

  carregarDetalhe(): void {
    const id = this.selecionado();
    if (id === null) return;
    this.local.set(null);
    this.erroDetalhe.set('');
    this.detalhes.next(id);
  }

  fecharDetalhe(focar = true): void {
    const id = this.selecionado();
    this.detalhes.next(null);
    this.selecionado.set(null);
    if (focar) requestAnimationFrame(() =>
      (document.getElementById('resultado-' + id) ?? document.getElementById('titulo-resultados'))?.focus());
  }

  sair(): void {
    this.auth.logout();
    requestAnimationFrame(() => document.getElementById('entrar-mapa')?.focus());
  }

  private atualizar(pagina = 1): void {
    const pesquisa = this.pesquisa();
    const categoria = this.categoria();
    const filtro: FiltroLocais = pesquisa ? { [pesquisa.campo]: pesquisa.texto } : { ...this.limites };
    if (categoria) filtro.categoria = categoria;
    this.consultar({ filtro, pagina, geografica: !pesquisa });
  }

  private consultar(consulta: Consulta): void {
    this.ultimaConsulta = consulta;
    this.carregando.set(true);
    this.erro.set('');
    if (consulta.pagina <= 1) {
      this.maisDisponivel.set(false);
      if (!consulta.geografica) this.locais.set([]);
    }
    this.consultas.next(consulta);
  }

  private executar(consulta: Consulta): Observable<ResultadoLocais> {
    return consulta.geografica
      ? timer(300).pipe(switchMap(() => this.api.regiao(consulta.filtro)))
      : this.api.pagina(consulta.filtro, consulta.pagina, TAMANHO_PESQUISA).pipe(
        map(locais => ({ locais, incompleto: locais.length === TAMANHO_PESQUISA })),
      );
  }
}

function mensagemApi(erro: HttpErrorResponse): string {
  if (erro.status === 0) return 'Não foi possível conectar à API. Confira sua conexão e tente novamente.';
  if (erro.status === 400) return 'Confira os dados da pesquisa. Para CEP, use oito dígitos.';
  return 'A API está temporariamente indisponível. O serviço pode levar alguns segundos para iniciar.';
}
