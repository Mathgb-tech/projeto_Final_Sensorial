import type { OrigemProximidade } from './proximidade';
import type { FeatureCollection, Point } from 'geojson';
import { EMPTY, expand, map, Observable, reduce } from 'rxjs';

export interface LocalResposta {
  id: number;
  nome: string;
  tipo: 'Estabelecimento' | 'PontoSensorial';
  categoria: string;
  endereco: string | null;
  latitude: number;
  longitude: number;
  dataCadastro: string;
  origem: 'OPENSTREETMAP' | 'COMUNIDADE';
  osmId: number | null;
  osmTipo: 'node' | 'way' | 'relation' | null;
  codigoBairro: string | null;
  bairro: string | null;
  cep: string | null;
  numero: string | null;
  cidade: string;
  uf: string;
  descricao: string | null;
  dataAtualizacao: string;
  totalAvaliacoes: number;
  distanciaMetros?: number | null;
}

export interface Limites {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export type CampoPesquisa = 'nome' | 'cep' | 'bairro' | 'endereco';
export type FiltroLocais = Partial<Record<CampoPesquisa | 'categoria' | 'tipo', string>> & Partial<Limites> & Partial<OrigemProximidade>;
export type ResultadoLocais<T = LocalResposta> = { locais: T[]; incompleto: boolean };
export type PontosLocais = FeatureCollection<Point, { id: number; totalAvaliacoes: number }>;

export const CATEGORIAS = ['Alimentação', 'Comércio', 'Saúde', 'Educação', 'Lazer', 'Cultura', 'Hospedagem', 'Outros'];
export const SALVADOR = { latitude: -12.975, longitude: -38.47, zoom: 12.2 };
export const NAVEGACAO: Limites = { minLat: -13.095, maxLat: -12.72, minLng: -38.76, maxLng: -38.26 };
export const REGIAO_INICIAL: Limites = { minLat: -13.02, maxLat: -12.93, minLng: -38.53, maxLng: -38.41 };
export const TAMANHO_PESQUISA = 50;
export const TAMANHO_PAGINA = 200;
export const MAX_PAGINAS = 3;

export function estaNaArea(latitude: number, longitude: number): boolean {
  return latitude >= NAVEGACAO.minLat && latitude <= NAVEGACAO.maxLat &&
    longitude >= NAVEGACAO.minLng && longitude <= NAVEGACAO.maxLng;
}

export function geoJson(locais: readonly LocalResposta[]): PontosLocais {
  return {
    type: 'FeatureCollection',
    features: locais.map(local => ({
      type: 'Feature', id: local.id, properties: { id: local.id, totalAvaliacoes: local.totalAvaliacoes },
      geometry: { type: 'Point', coordinates: [local.longitude, local.latitude] },
    })),
  };
}

export function unicosPorId<T>(locais: readonly T[], identificar: (item: T) => number): T[] {
  return [...new Map(locais.map(item => [identificar(item), item])).values()];
}

export function carregarPaginas<T>(
  carregar: (pagina: number) => Observable<T[]>, identificar: (item: T) => number,
): Observable<ResultadoLocais<T>> {
  return carregar(1).pipe(
    map(locais => ({ locais, pagina: 1 })),
    expand(({ locais, pagina }) => locais.length < TAMANHO_PAGINA || pagina >= MAX_PAGINAS
      ? EMPTY : carregar(pagina + 1).pipe(map(proximos => ({ locais: proximos, pagina: pagina + 1 })))),
    reduce((resultado: ResultadoLocais<T>, { locais, pagina }) => ({
      locais: [...resultado.locais, ...locais],
      incompleto: pagina === MAX_PAGINAS && locais.length === TAMANHO_PAGINA,
    }), { locais: [], incompleto: false }),
    map(resultado => ({ ...resultado, locais: unicosPorId(resultado.locais, identificar) })),
  );
}

export type Coordenada = Pick<LocalResposta, 'latitude' | 'longitude'>;
export type ConsultaDuplicidade = Coordenada & Pick<LocalResposta, 'nome' | 'categoria'>;
export type CadastroLocal = ConsultaDuplicidade &
  Pick<LocalResposta, 'tipo' | 'endereco' | 'cep' | 'numero' | 'descricao'> & {
    confirmarLocalDistinto: boolean;
  };

export interface PossivelDuplicado {
  id: number;
  nome: string;
  categoria: string;
  endereco: string | null;
  bairro: string | null;
  distanciaMetros: number;
}

export type ConflitoLocal = { titulo: string; candidatos: PossivelDuplicado[] };

// Sobrepõe contagens recebidas enquanto uma consulta de locais estava em andamento.
export class ContagensLocais {
  private revisao = 0;
  private readonly atualizacoes = new Map<number, { revisao: number; total: number }>();

  iniciarConsulta(): number {
    return this.revisao;
  }

  registrar(id: number, total: number): void {
    this.atualizacoes.set(id, { revisao: ++this.revisao, total });
  }

  aplicar(local: LocalResposta, revisaoConsulta: number): LocalResposta {
    const atualizacao = this.atualizacoes.get(local.id);
    return atualizacao && atualizacao.revisao > revisaoConsulta
      ? { ...local, totalAvaliacoes: atualizacao.total } : local;
  }
}
