export interface DadosAvaliacao {
  nivelRuido: number | null;
  nivelIluminacao: number | null;
  nivelAglomeracao: number | null;
  nivelOdores: number | null;
  luzesPiscantes: boolean | null;
  espacoTranquilo: boolean | null;
  comentario: string | null;
  dataVisita: string;
}

export interface AvaliacaoPropria extends DadosAvaliacao {
  id: number;
  localId: number;
  dataRegistro: string;
}

export interface AvaliacaoPublica extends DadosAvaliacao {
  id: number;
  nomeAutor: string;
  dataRegistro: string;
}

export interface IntensidadeSensorial {
  media: number | null;
  quantidade: number;
}

export interface FrequenciaSensorial {
  sim: number;
  nao: number;
  quantidade: number;
  percentualSim: number | null;
}

export interface PerfilSensorial {
  localId: number;
  totalAvaliacoes: number;
  ruido: IntensidadeSensorial;
  iluminacao: IntensidadeSensorial;
  aglomeracao: IntensidadeSensorial;
  odores: IntensidadeSensorial;
  luzesPiscantes: FrequenciaSensorial;
  espacoTranquilo: FrequenciaSensorial;
}

export const INTENSIDADES = [
  { campo: 'nivelRuido', perfil: 'ruido', titulo: 'Ruído' },
  { campo: 'nivelIluminacao', perfil: 'iluminacao', titulo: 'Iluminação' },
  { campo: 'nivelAglomeracao', perfil: 'aglomeracao', titulo: 'Aglomeração' },
  { campo: 'nivelOdores', perfil: 'odores', titulo: 'Odores' },
] as const;

export const FREQUENCIAS = [
  { campo: 'luzesPiscantes', titulo: 'Luzes piscantes', pergunta: 'O local possui luzes piscantes?' },
  { campo: 'espacoTranquilo', titulo: 'Espaço tranquilo', pergunta: 'O local possui um espaço tranquilo?' },
] as const;

export const ESCALA = ['Muito baixa', 'Baixa', 'Moderada', 'Alta', 'Muito alta'];
export const LIMITE_AVALIACOES = 20;
export const MAX_PAGINA_AVALIACOES = 10000;

export function carregarMaisAvaliacoes(pagina: number, recebidas: number): boolean {
  return recebidas === LIMITE_AVALIACOES && pagina < MAX_PAGINA_AVALIACOES;
}

export function intensidadeValida(valor: number | null): boolean {
  return valor === null || (Number.isInteger(valor) && valor >= 1 && valor <= 5);
}

export function temCaracteristica(dados: DadosAvaliacao): boolean {
  return INTENSIDADES.some(({ campo }) => typeof dados[campo] === 'number' && intensidadeValida(dados[campo])) ||
    FREQUENCIAS.some(({ campo }) => typeof dados[campo] === 'boolean');
}

export function dataVisitaLocal(instante: Date): string {
  const dois = (valor: number) => String(valor).padStart(2, '0');
  return `${String(instante.getFullYear()).padStart(4, '0')}-${dois(instante.getMonth() + 1)}-${dois(instante.getDate())}T` +
    `${dois(instante.getHours())}:${dois(instante.getMinutes())}`;
}

export function visitaEmUtc(valor: string, agora = Date.now(), original?: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor) || valor.startsWith('0000')) return null;
  if (original) {
    const anterior = new Date(original);
    if (dataVisitaLocal(anterior) === valor) return anterior.getTime() <= agora ? original : null;
  }
  const instante = new Date(valor);
  if (!Number.isFinite(instante.getTime()) || dataVisitaLocal(instante) !== valor ||
      instante.getTime() > agora) return null;
  instante.setUTCSeconds(0, 0);
  return instante.toISOString();
}

export function formularioDaAvaliacao(avaliacao: AvaliacaoPropria): DadosAvaliacao {
  return {
    nivelRuido: avaliacao.nivelRuido, nivelIluminacao: avaliacao.nivelIluminacao,
    nivelAglomeracao: avaliacao.nivelAglomeracao, nivelOdores: avaliacao.nivelOdores,
    luzesPiscantes: avaliacao.luzesPiscantes, espacoTranquilo: avaliacao.espacoTranquilo,
    comentario: avaliacao.comentario, dataVisita: dataVisitaLocal(new Date(avaliacao.dataVisita)),
  };
}

export function mensagemAvaliacao(status: number): string {
  switch (status) {
    case 400: return 'Revise as características, a data da visita e o comentário.';
    case 401: return 'Sua sessão expirou. Entre novamente para continuar.';
    case 404: return 'O local ou a avaliação não está mais disponível.';
    case 409: return 'Você já tem uma avaliação para este local. Consulte sua avaliação para editá-la.';
    default: return 'Não foi possível acessar as avaliações. Tente novamente.';
  }
}

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export function textoMedia(media: number | null): string {
  return media === null ? 'Sem dados' : decimal.format(media) + ' de 5';
}

// As faixas de leitura arredondam ao inteiro mais próximo (meios sobem).
// A média publicada continua sendo exibida com a precisão fornecida pela API.
export function faixaDaIntensidade(media: number | null): string {
  return media === null ? '' : ESCALA[Math.round(media) - 1] ?? '';
}

export function textoFrequencia(frequencia: FrequenciaSensorial): string {
  const { sim, quantidade, percentualSim } = frequencia;
  if (percentualSim === null) return 'Ainda não há respostas sobre esta característica.';
  const base = quantidade === 1 ? '1 resposta' : quantidade + ' respostas';
  if (sim === 0) return `Nenhuma presença relatada (0%) em ${base}.`;
  return `${sim} de ${base} ${sim === 1 ? 'indicou' : 'indicaram'} presença (${decimal.format(percentualSim)}%).`;
}

export function resumoFrequencia({ sim, quantidade }: FrequenciaSensorial): string {
  if (!quantidade) return 'Sem dados';
  if (sim === 0) return 'Nenhum visitante relatou presença';
  if (sim === quantidade) return 'Presença relatada por todos';
  return sim * 2 > quantidade ? 'Presença relatada pela maioria' : 'Presença relatada por parte dos visitantes';
}
