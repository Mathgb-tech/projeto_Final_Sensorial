import type { LocalResposta } from './locais-dados';

export interface LocalRecomendado {
  local: LocalResposta;
  compatibilidade: number | null;
  estado: 'CompatibilidadeCalculada' | 'DadosInsuficientes';
  caracteristicasNecessarias: number;
  caracteristicasComparaveis: number;
  cobertura: number;
  caracteristicasSemDados: string[];
  respostasPorCaracteristica: Record<string, number>;
}

export const caracteristicas = new Map([
  ['ruido', 'Ruído'], ['iluminacao', 'Iluminação'], ['aglomeracao', 'Aglomeração'],
  ['odores', 'Odores'], ['luzesPiscantes', 'Luzes piscantes'],
]);

const formatoIndice = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function indiceEstimado(item: LocalRecomendado): string | null {
  return item.estado === 'CompatibilidadeCalculada' && item.compatibilidade !== null
    ? formatoIndice.format(item.compatibilidade) + '/100' : null;
}

export function pendenciaRecomendacao(status: number, codigo: unknown) {
  if (status === 403 && codigo === 'consentimento_necessario') return 'consentimento';
  if (status === 400 && codigo === 'sensibilidades_necessarias') return 'sensibilidades';
  return null;
}
