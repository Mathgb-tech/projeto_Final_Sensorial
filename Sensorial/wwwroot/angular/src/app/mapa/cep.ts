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
