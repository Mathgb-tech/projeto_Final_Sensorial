import { Acessibilidade } from '../acessibilidade';
import { AfterViewInit, Component, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import type { GeoJSONSource, Map as MapaSdk } from '@maptiler/sdk';
import type { FeatureCollection } from 'geojson';
import { circuloGeografico, OrigemProximidade, PosicaoGps } from './proximidade';
import { environment } from '../../environments/environment';
import { Coordenada, estaNaArea, geoJson, Limites, LocalResposta, NAVEGACAO, SALVADOR } from './locais-dados';

const FONTE = 'sensorial-locais';
const GRUPO = 'sensorial-grupos';
const CONTAGEM = 'sensorial-contagem';
const PONTO = 'sensorial-pontos';
const CENTRO_PONTO = 'sensorial-pontos-centro';
const GPS = 'sensorial-localizacao';
const RASCUNHO = 'sensorial-ponto-cadastro';
const ZOOM_MAX_AGRUPAMENTO = 15;

@Component({
  selector: 'app-mapa-canvas',
  template: `
    <div #canvas class="canvas" aria-label="Mapa interativo de Salvador"></div>
    @if (mobile()) {
      <span id="ajuda-zoom-mapa" class="sr-only">Com o mapa em foco, use as teclas mais e menos para ajustar o zoom.</span>
    }
    @if (pronto() || (mobile() && !cadastrando())) {
      <div class="map-tools">
        <button type="button" class="map-button" aria-label="Minha localização"
          (click)="localizar()" [disabled]="!pronto()" [attr.aria-pressed]="rastreando()" [class.map-button-primary]="rastreando()"
          [attr.title]="rastreando() ? 'Parar acompanhamento da localização' : 'Minha localização'">
          <svg class="map-icon" aria-hidden="true"><use href="sensorial-mapa-icones.svg#locate-fixed"/></svg>
        </button>
        @if (mobile()) {
          @if (!cadastrando()) {
            <button id="cadastrar-local" type="button" class="map-button" aria-label="Adicionar estabelecimento"
              title="Adicionar estabelecimento" [disabled]="bloqueado()" (click)="cadastrar.emit()">
              <svg class="map-icon" aria-hidden="true"><use href="sensorial-mapa-icones.svg#plus"/></svg>
            </button>
            <button id="personalizar-mapa" type="button" class="map-button botao-personalizar" aria-label="Para mim"
              title="Para mim" aria-describedby="descricao-personalizacao-mobile" [attr.aria-pressed]="personalizado()"
              [class.map-button-primary]="personalizado()" [disabled]="bloqueado()" (click)="personalizar.emit()">
              <svg class="map-icon" aria-hidden="true"><use href="sensorial-mapa-icones.svg#sliders"/></svg>
              @if (personalizado()) {
                <svg class="map-icon personalizacao-ativa" aria-hidden="true"><use href="sensorial-mapa-icones.svg#check"/></svg>
              }
            </button>
            <span id="descricao-personalizacao-mobile" class="sr-only">Priorizar locais compatíveis com minhas sensibilidades.</span>
          }
        } @else {
          <div class="zoom-controls" aria-label="Zoom do mapa" role="group">
            <button type="button" class="map-button" aria-label="Aproximar mapa" title="Aproximar mapa" (click)="zoom(1)">
              <svg class="map-icon" aria-hidden="true"><use href="sensorial-mapa-icones.svg#plus"/></svg>
            </button>
            <button type="button" class="map-button" aria-label="Afastar mapa" title="Afastar mapa" (click)="zoom(-1)">
              <svg class="map-icon" aria-hidden="true"><use href="sensorial-mapa-icones.svg#minus"/></svg>
            </button>
          </div>
        }
      </div>
    }
    @if (pronto()) {
      @if (!selecionandoPosicao()) {
        <aside class="legenda" aria-label="Legenda dos locais no mapa">
          <span><i class="map-marker map-marker-reviewed" aria-hidden="true"></i> Com avaliações</span>
          <span><i class="map-marker" aria-hidden="true"></i> Sem avaliações</span>
        </aside>
      }
      @if (selecionandoPosicao()) {
        <div class="pick-tools">
          <button type="button" class="map-button" (click)="escolherCentro()">Usar centro do mapa</button>
        </div>
      }
      @if (localizando() || mensagemLocalizacao()) {
        <p class="location-message" role="status">{{ localizando() ? 'Localizando…' : mensagemLocalizacao() }}</p>
      }
    } @else {
      <div class="map-status">
        <div class="map-status-card">
          <img src="sensorial-logo-mark-mineral.svg" width="64" height="64" alt="">
          @if (erro()) {
            <h2>Mapa indisponível</h2>
            <p role="status">{{ erro() }}</p>
            @if (temChave) { <button type="button" class="secondary" (click)="iniciar()">Tentar carregar o mapa</button> }
          } @else {
            <p role="status">Carregando mapa de Salvador…</p>
          }
        </div>
      </div>
    }
  `,
  styleUrl: './mapa-canvas.css',
})
export class MapaCanvas implements AfterViewInit {
  private readonly acessibilidade = inject(Acessibilidade);
  private readonly canvas = viewChild.required<ElementRef<HTMLDivElement>>('canvas');
  private mapa?: MapaSdk;
  private estiloClaro?: ReturnType<MapaSdk['getStyle']>;
  private estiloEscuroUrl = '';
  private temaCartografico: 'claro' | 'escuro' = 'claro';
  private readonly revisaoEstilo = signal(0);
  private tentativa = 0;
  private temporizador?: ReturnType<typeof setTimeout>;
  private readonly destroy = inject(DestroyRef);

  readonly mobile = input(false);
  readonly cadastrando = input(false);
  readonly personalizado = input(false);
  readonly bloqueado = input(false);
  readonly cadastrar = output<void>();
  readonly personalizar = output<void>();
  readonly locais = input.required<readonly LocalResposta[]>();
  readonly selecionado = input<number | null>(null);
  readonly selecionandoPosicao = input(false);
  readonly posicaoTemporaria = input<Coordenada | null>(null);
  readonly origemProximidade = input<OrigemProximidade | null>(null);
  readonly posicaoAtualizada = output<PosicaoGps | null>();
  readonly acompanhamentoDesativado = output<void>();
  readonly posicaoGps = signal<PosicaoGps | null>(null);
  readonly rastreando = signal(false);
  private idGps?: number;
  private geracaoGps = 0;
  readonly posicaoEscolhida = output<Coordenada>();
  readonly disponibilidade = output<boolean>();
  readonly limitesAlterados = output<Limites>();
  readonly movimentoIniciado = output<void>();
  readonly localSelecionado = output<number>();
  readonly marcadorSobMouse = output<number | null>();
  readonly marcadoresAtualizados = output<void>();
  readonly temChave = !!environment.maptilerApiKey;
  readonly pronto = signal(false);
  readonly erro = signal('');
  readonly localizando = signal(false);
  readonly mensagemLocalizacao = signal('');

  constructor() {
    effect(() => {
      const mobile = this.mobile();
      const canvas = this.pronto() ? this.mapa?.getCanvas() : undefined;
      if (mobile) canvas?.setAttribute('aria-describedby', 'ajuda-zoom-mapa');
      else canvas?.removeAttribute('aria-describedby');
    });
    effect(limpar => {
      const escuro = this.acessibilidade.aparencia() === 'escuro';
      if (!this.pronto()) return;
      const mapa = this.mapa;
      if (!mapa || this.temaCartografico === (escuro ? 'escuro' : 'claro')) return;
      if (!escuro && this.estiloClaro) {
        this.temaCartografico = 'claro';
        this.trocarEstilo(mapa, this.estiloClaro);
        return;
      }
      const pedido = new AbortController();
      limpar(() => pedido.abort());
      void fetch(this.estiloEscuroUrl, { signal: pedido.signal }).then(async resposta => {
        if (!resposta.ok || pedido.signal.aborted || this.mapa !== mapa) return;
        const estilo = await resposta.json();
        if (!pedido.signal.aborted && this.mapa === mapa && estilo?.version === 8 && Array.isArray(estilo.layers)) {
          this.trocarEstilo(mapa, estilo);
          this.temaCartografico = 'escuro';
        }
      }).catch(() => { /* Conserva a cartografia disponível quando a variante escura falha. */ });
    });
    effect(() => {
      this.revisaoEstilo();
      const dados = geoJson(this.locais());
      const fonte = this.pronto() ? this.mapa?.getSource<GeoJSONSource>(FONTE) : undefined;
      if (fonte) {
        this.marcadoresAtualizados.emit();
        fonte.setData(dados);
      }
    });
    effect(() => {
      const id = this.selecionado();
      this.revisaoEstilo();
      const contraste = this.acessibilidade.preferencias().contraste;
      if (this.pronto() && this.mapa?.getLayer(PONTO)) {
        this.mapa.setPaintProperty(GRUPO, 'circle-stroke-width', contraste ? 4 : 2);
        this.mapa.setPaintProperty(GRUPO, 'circle-color', contraste ? '#103932' : '#286660');
        this.mapa.setPaintProperty(PONTO, 'circle-color', [
          'case', ['>', ['number', ['get', 'totalAvaliacoes'], 0], 0], contraste ? '#103932' : '#286660', '#f4f7f5',
        ]);

        this.mapa?.setPaintProperty(PONTO, 'circle-radius', [
          'case', ['==', ['get', 'id'], id ?? -1], 11, 8,
        ]);
        this.mapa?.setPaintProperty(PONTO, 'circle-stroke-width', [
          'case', ['==', ['get', 'id'], id ?? -1], contraste ? 5 : 3, contraste ? 4 : 2,
        ]);
        this.mapa?.setPaintProperty(PONTO, 'circle-stroke-color', [
          'case', ['==', ['get', 'id'], id ?? -1], '#1b2928',
          ['>', ['number', ['get', 'totalAvaliacoes'], 0], 0], '#ffffff', '#50635e',
        ]);
      }
    });
    effect(() => {
      this.revisaoEstilo();
      const ponto = this.posicaoTemporaria();
      if (this.pronto()) this.mapa?.getSource<GeoJSONSource>(RASCUNHO)?.setData({
        type: 'FeatureCollection',
        features: ponto ? [{
          type: 'Feature', properties: {},
          geometry: { type: 'Point', coordinates: [ponto.longitude, ponto.latitude] },
        }] : [],
      });
    });
    effect(() => {
      this.revisaoEstilo();
      const posicao = this.posicaoGps();
      const origem = this.origemProximidade();
      const dados: FeatureCollection = { type: 'FeatureCollection', features: [] };
      if (origem) dados.features.push(circuloGeografico(origem, origem.raioMetros, 'raio'));
      if (posicao) {
        dados.features.push(circuloGeografico(posicao, posicao.precisao, 'precisao'), {
          type: 'Feature', properties: { tipo: 'usuario' },
          geometry: { type: 'Point', coordinates: [posicao.longitude, posicao.latitude] },
        });
      }
      if (this.pronto()) this.mapa?.getSource<GeoJSONSource>(GPS)?.setData(dados);
    });
    this.destroy.onDestroy(() => {
      this.encerrarLocalizacao();
      this.tentativa++;
      this.liberar();
    });
  }

  ngAfterViewInit(): void {
    const observer = new ResizeObserver(() => this.mapa?.resize());
    observer.observe(this.canvas().nativeElement);
    this.destroy.onDestroy(() => observer.disconnect());
    void this.iniciar();
  }

  async iniciar(): Promise<void> {
    const tentativa = ++this.tentativa;
    this.liberar();
    this.pronto.set(false);
    this.disponibilidade.emit(false);
    this.erro.set('');
    if (!this.temChave) {
      this.erro.set('A chave do MapTiler ainda não foi configurada. Você pode pesquisar e consultar locais na lista.');
      return;
    }

    try {
      const sdk = await import('@maptiler/sdk');
      if (tentativa !== this.tentativa) return;
      sdk.setWorkerUrl(new URL('maptiler/maplibre-gl-worker.mjs', document.baseURI).href);
      const mapa = new sdk.Map({
        apiKey: environment.maptilerApiKey,
        container: this.canvas().nativeElement,
        style: sdk.MapStyle.STREETS.PASTEL,
        center: [SALVADOR.longitude, SALVADOR.latitude],
        zoom: SALVADOR.zoom,
        minZoom: 10,
        maxZoom: 19,
        maxBounds: [[NAVEGACAO.minLng, NAVEGACAO.minLat], [NAVEGACAO.maxLng, NAVEGACAO.maxLat]],
        renderWorldCopies: false,
        maptilerLogo: true,
        navigationControl: false,
        geolocateControl: false,
        geolocate: false,
        dragRotate: false,
        touchPitch: false,
        attributionControl: { compact: false },
      });
      const estiloEscuro = new URL(sdk.MapStyle.STREETS.DARK.getExpandedStyleURL());
      estiloEscuro.searchParams.set('key', environment.maptilerApiKey);
      this.estiloEscuroUrl = estiloEscuro.href;
      this.temaCartografico = 'claro';
      this.mapa = mapa;
      mapa.touchZoomRotate.disableRotation();
      mapa.getCanvas().setAttribute('aria-label', 'Mapa de Salvador. Os locais também estão disponíveis na lista.');
      this.temporizador = setTimeout(() => {
        if (!this.pronto()) this.falhar('O mapa demorou para carregar. Você pode tentar novamente ou usar a lista.');
      }, 18_000);
      mapa.on('error', evento => {
        if (tentativa !== this.tentativa) return;
        const erro = evento.error as Error & { status?: number };
        if (erro?.status === 401 || erro?.status === 403 || /API key|unauthorized|forbidden/i.test(erro?.message ?? '')) {
          this.falhar('O MapTiler recusou a chave. Verifique a chave e os domínios autorizados.');
        } else if (erro?.message?.startsWith('Worker failed to load')) {
          this.falhar('Não foi possível carregar os recursos do mapa. Você pode continuar pela lista.');
        }
      });
      mapa.once('load', () => {
        if (tentativa !== this.tentativa) return;
        try {
          this.estiloClaro = mapa.getStyle();
          this.instalarCamadas(mapa);
          mapa.on('style.load', () => this.revisaoEstilo.update(valor => valor + 1));
          clearTimeout(this.temporizador);
          this.pronto.set(true);
          this.disponibilidade.emit(true);
          this.emitirLimites(mapa);
          mapa.on('click', evento => {
            if (this.selecionandoPosicao())
              this.posicaoEscolhida.emit({ latitude: evento.lngLat.lat, longitude: evento.lngLat.lng });
          });
          mapa.on('movestart', evento => { if (!('ajustePainel' in evento)) this.movimentoIniciado.emit(); });
          mapa.on('moveend', evento => { if (!('ajustePainel' in evento)) this.emitirLimites(mapa); });
        } catch {
          this.falhar('Não foi possível desenhar o mapa. Você pode tentar novamente ou usar a lista.');
        }
      });
    } catch {
      if (tentativa === this.tentativa)
        this.falhar('Não foi possível iniciar o mapa. Você pode tentar novamente ou usar a lista.');
    }
  }

  centralizar(latitude: number, longitude: number, zoom = ZOOM_MAX_AGRUPAMENTO + 1): void {
    this.mover({ center: [longitude, latitude], zoom });
  }

  mostrarLocal({ latitude, longitude }: Coordenada, painel: HTMLElement, busca?: HTMLElement,
    ajustePainel = false, mobile = false): boolean {
    const mapa = this.mapa;
    if (!mapa || !this.pronto()) return false;
    const area = this.canvas().nativeElement.getBoundingClientRect();
    const detalhe = painel.getBoundingClientRect();
    const painelLargo = detalhe.width > area.width * 0.8;
    const fimBusca = busca ? busca.getBoundingClientRect().bottom - area.top : 0;
    const topoDetalhe = detalhe.top - area.top;
    if (mobile && topoDetalhe - fimBusca < 38) return false;
    const offset: [number, number] = painelLargo
      ? [0, (Math.min(fimBusca, topoDetalhe) + topoDetalhe - area.height) / 2]
      : [(detalhe.right - area.left) / 2, 0];
    mapa.easeTo({
      center: [longitude, latitude],
      zoom: ajustePainel ? mapa.getZoom() : Math.max(ZOOM_MAX_AGRUPAMENTO + 1, mapa.getZoom()),
      offset,
      duration: this.acessibilidade.reduzirMovimento() ? 0 : 300,
    }, ajustePainel ? { ajustePainel } : undefined);
    return true;
  }

  zoom(delta: number): void {
    if (this.mapa) this.mover({ zoom: this.mapa.getZoom() + delta });
  }

  escolherCentro(): void {
    const centro = this.mapa?.getCenter();
    if (this.pronto() && centro)
      this.posicaoEscolhida.emit({ latitude: centro.lat, longitude: centro.lng });
  }

  localizar(): void {
    if (this.rastreando()) {
      this.encerrarLocalizacao();
      this.acompanhamentoDesativado.emit();
      this.mensagemLocalizacao.set('Acompanhamento da localização desativado.');
    } else this.acompanhar(true);
  }

  acompanhar(centralizar = false): void {
    if (this.idGps !== undefined) return;
    if (!navigator.geolocation) {
      this.mensagemLocalizacao.set('Este navegador não oferece acesso à localização.');
      return;
    }

    const geracao = ++this.geracaoGps;
    this.rastreando.set(true);
    this.localizando.set(true);
    this.mensagemLocalizacao.set('');
    this.idGps = navigator.geolocation.watchPosition(({ coords }) => {
      if (geracao !== this.geracaoGps) return;
      this.localizando.set(false);
      if (!estaNaArea(coords.latitude, coords.longitude)) {
        this.posicaoGps.set(null);
        this.posicaoAtualizada.emit(null);
        this.mensagemLocalizacao.set('Sua localização está fora da área de navegação do mapa de Salvador.');
        return;
      }
      const posicao = { latitude: coords.latitude, longitude: coords.longitude, precisao: Math.max(1, coords.accuracy) };
      this.posicaoGps.set(posicao);
      this.posicaoAtualizada.emit(posicao);
      if (centralizar) {
        centralizar = false;
        this.centralizar(posicao.latitude, posicao.longitude);
        this.mensagemLocalizacao.set('Mapa centralizado na sua localização.');
      } else if (posicao.precisao > 100) {
        this.mensagemLocalizacao.set('Localização com baixa precisão.');
      } else if (this.mensagemLocalizacao() !== 'Mapa centralizado na sua localização.') {
        this.mensagemLocalizacao.set('');
      }
    }, erro => {
      if (geracao !== this.geracaoGps) return;
      this.encerrarLocalizacao();
      this.posicaoAtualizada.emit(null);
      this.mensagemLocalizacao.set(erro.code === 1 ? 'Permissão de localização negada. O mapa continua disponível.'
        : erro.code === 3 ? 'A localização demorou para responder. Tente novamente.'
        : 'Sua localização está indisponível no momento.');
    }, { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 });
  }

  private encerrarLocalizacao(): void {
    this.geracaoGps++;
    if (this.idGps !== undefined) navigator.geolocation.clearWatch(this.idGps);
    this.idGps = undefined;
    this.localizando.set(false);
    this.rastreando.set(false);
    this.posicaoGps.set(null);
  }

  private mover(opcoes: { center?: [number, number]; zoom: number }): void {
    if (!this.pronto() || !this.mapa) return;
    if (this.acessibilidade.reduzirMovimento()) this.mapa.jumpTo(opcoes);
    else this.mapa.easeTo({ ...opcoes, duration: 300 });
  }

  private instalarCamadas(mapa: MapaSdk): void {
    for (const camada of mapa.getStyle().layers) {
      if (/^poi(?:[ _-]|$)/i.test(camada.id) ||
        ('source-layer' in camada && camada['source-layer'] === 'poi')) {
        mapa.setLayoutProperty(camada.id, 'visibility', 'none');
      }
    }

    mapa.addSource(GPS, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    for (const { tipo, cor, opacidade } of [
      { tipo: 'precisao', cor: '#1763ad', opacidade: .13 },
      { tipo: 'raio', cor: '#286660', opacidade: .20 },
    ]) {
      mapa.addLayer({ id: GPS + '-' + tipo, source: GPS, type: 'fill', filter: ['==', ['get', 'tipo'], tipo],
        paint: { 'fill-color': cor, 'fill-opacity': opacidade } });
      mapa.addLayer({ id: GPS + '-' + tipo + '-contorno', source: GPS, type: 'line', filter: ['==', ['get', 'tipo'], tipo],
        paint: { 'line-color': cor, 'line-width': tipo === 'raio' ? 2 : 1, 'line-opacity': tipo === 'raio' ? 1 : .45 } });
    }
    mapa.addLayer({ id: GPS + '-usuario', source: GPS, type: 'circle', filter: ['==', ['get', 'tipo'], 'usuario'],
      paint: { 'circle-radius': 7, 'circle-color': '#1763ad', 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } });
    mapa.addSource(FONTE, { type: 'geojson', data: geoJson(this.locais()), cluster: true,
      clusterRadius: 42, clusterMaxZoom: ZOOM_MAX_AGRUPAMENTO });
    mapa.addLayer({
      id: GRUPO, type: 'circle', source: FONTE, filter: ['has', 'point_count'],
      paint: { 'circle-color': '#286660', 'circle-radius': ['step', ['get', 'point_count'], 16, 25, 20, 100, 25],
        'circle-stroke-color': '#f4f7f5', 'circle-stroke-width': 2 },
    });
    if (mapa.getStyle().glyphs) {
      mapa.addLayer({
        id: CONTAGEM, type: 'symbol', source: FONTE, filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-allow-overlap': true },
        paint: { 'text-color': '#ffffff' },
      });
    }
    mapa.addLayer({
      id: PONTO, type: 'circle', source: FONTE, filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': ['case', ['>', ['number', ['get', 'totalAvaliacoes'], 0], 0], '#286660', '#f4f7f5'],
        'circle-radius': 8, 'circle-stroke-width': 2, 'circle-stroke-color': '#50635e',
      },
    });
    mapa.addLayer({
      id: CENTRO_PONTO, type: 'circle', source: FONTE,
      filter: ['all', ['!', ['has', 'point_count']], ['>', ['number', ['get', 'totalAvaliacoes'], 0], 0]],
      paint: { 'circle-color': '#ffffff', 'circle-radius': 2.3 },
    });
    mapa.addSource(RASCUNHO, { type: 'geojson', data: geoJson([]) });
    mapa.addLayer({
      id: RASCUNHO, type: 'circle', source: RASCUNHO,
      paint: { 'circle-color': '#e2ac71', 'circle-radius': 11,
        'circle-stroke-width': 3, 'circle-stroke-color': '#1b2928' },
    });
    mapa.on('click', PONTO, evento => {
      if (this.selecionandoPosicao()) return;
      const id = evento.features?.[0]?.properties?.['id'];
      if (typeof id === 'number') this.localSelecionado.emit(id);
    });
    mapa.on('click', GRUPO, evento => {
      if (this.selecionandoPosicao()) return;
      const grupo = evento.features?.[0];
      const id = grupo?.properties?.['cluster_id'];
      if (typeof id !== 'number' || grupo?.geometry.type !== 'Point') return;
      const [longitude, latitude] = grupo.geometry.coordinates;
      void mapa.getSource<GeoJSONSource>(FONTE)?.getClusterExpansionZoom(id)
        .then(zoom => { if (this.mapa === mapa) this.centralizar(latitude, longitude, zoom); })
        .catch(() => { if (this.mapa === mapa) this.zoom(1); });
    });
    mapa.on('mousemove', PONTO, evento => {
      if (this.mobile() || this.cadastrando() || this.selecionado() !== null || mapa.isMoving()) return;
      const propriedades = evento.features?.[0]?.properties;
      const id = propriedades?.['id'];
      if (Number.isSafeInteger(id) && id > 0 && propriedades?.['point_count'] === undefined
        && propriedades?.['cluster_id'] === undefined) this.marcadorSobMouse.emit(id);
    });
    mapa.on('mouseleave', PONTO, () => this.marcadorSobMouse.emit(null));
    for (const camada of [PONTO, GRUPO]) {
      mapa.on('mouseenter', camada, () => { mapa.getCanvas().style.cursor = 'pointer'; });
      mapa.on('mouseleave', camada, () => { mapa.getCanvas().style.cursor = ''; });
    }
  }

  private trocarEstilo(mapa: MapaSdk, estilo: ReturnType<MapaSdk['getStyle']>): void {
    const anterior = mapa.getStyle();
    const fontes = Object.fromEntries(Object.entries(anterior.sources)
      .filter(([id]) => id === FONTE || id === RASCUNHO || id === GPS));
    const camadas = anterior.layers.filter(camada => 'source' in camada
      && (camada.source === FONTE || camada.source === RASCUNHO || camada.source === GPS)
      && (camada.id !== CONTAGEM || !!estilo.glyphs));
    if (estilo.glyphs && !camadas.some(camada => camada.id === CONTAGEM)) {
      camadas.push({
        id: CONTAGEM, type: 'symbol', source: FONTE, filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-allow-overlap': true },
        paint: { 'text-color': '#ffffff' },
      });
    }
    mapa.setStyle({ ...estilo, sources: { ...estilo.sources, ...fontes }, layers: [...estilo.layers, ...camadas] });
  }

  private emitirLimites(mapa: MapaSdk): void {
    const limites = mapa.getBounds();
    this.limitesAlterados.emit({
      minLat: Math.max(-90, limites.getSouth()), maxLat: Math.min(90, limites.getNorth()),
      minLng: Math.max(-180, limites.getWest()), maxLng: Math.min(180, limites.getEast()),
    });
  }

  private falhar(mensagem: string): void {
    if (this.pronto() && this.mapa) this.emitirLimites(this.mapa);
    this.tentativa++;
    this.pronto.set(false);
    this.disponibilidade.emit(false);
    this.localizando.set(false);
    this.erro.set(mensagem);
    this.liberar();
  }

  private liberar(): void {
    clearTimeout(this.temporizador);
    // Remove o mapa, seus eventos e os workers associados.
    this.mapa?.remove();
    this.mapa = undefined;
  }
}
