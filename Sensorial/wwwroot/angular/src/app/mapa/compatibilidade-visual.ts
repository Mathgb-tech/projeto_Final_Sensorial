const faixas = [
  {
    minimo: 96, cor: '#286660', titulo: 'Excelente compatibilidade',
    descricao: 'Os relatos disponíveis indicam uma excelente compatibilidade com seu perfil sensorial.',
  },
  {
    minimo: 86, cor: '#618023', titulo: 'Alta compatibilidade',
    descricao: 'O ambiente apresenta características bastante alinhadas às suas necessidades sensoriais.',
  },
  {
    minimo: 78, cor: '#927714', titulo: 'Boa compatibilidade',
    descricao: 'As características relatadas indicam uma boa compatibilidade com suas sensibilidades.',
  },
  {
    minimo: 60, cor: '#B26122', titulo: 'Compatibilidade razoável',
    descricao: 'Este local pode ser uma opção, mas alguns estímulos merecem sua atenção.',
  },
  {
    minimo: 0, cor: '#B84444', titulo: 'Baixa compatibilidade',
    descricao: 'Este ambiente pode não atender bem às suas necessidades sensoriais. Considere outras opções.',
  },
];

const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });

export function apresentarCompatibilidade(valor: number | null) {
  if (valor === null || !Number.isFinite(valor) || valor > 100) return null;
  const faixa = faixas.find(({ minimo }) => valor >= minimo);
  return faixa ? { valor, percentual: percentual.format(valor / 100), ...faixa } : null;
}

export type CompatibilidadeVisual = NonNullable<ReturnType<typeof apresentarCompatibilidade>>;
