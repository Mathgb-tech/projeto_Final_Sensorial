export interface EnderecoViaCep {
  erro?: boolean | string;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
}

export function normalizarCep(valor: string): string | null {
  const cep = valor.replace(/[.\s-]/g, '');
  return /^\d{8}$/.test(cep) ? cep : null;
}

export function cepDeSalvador(endereco: EnderecoViaCep): boolean {
  return endereco.localidade?.trim().toLowerCase() === 'salvador' && endereco.uf?.trim().toUpperCase() === 'BA';
}

export function situacaoViaCep(endereco: EnderecoViaCep | null): 'nao-encontrado' | 'incompleto' | 'fora' | 'salvador' {
  if (endereco?.erro === true || endereco?.erro === 'true') return 'nao-encontrado';
  if (typeof endereco?.localidade !== 'string' || typeof endereco.uf !== 'string'
      || !endereco.localidade.trim() || !endereco.uf.trim()) return 'incompleto';
  return cepDeSalvador(endereco) ? 'salvador' : 'fora';
}
