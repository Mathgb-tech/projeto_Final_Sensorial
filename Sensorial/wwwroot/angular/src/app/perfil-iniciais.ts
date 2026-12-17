export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = Array.from(partes[0])[0] ?? '';
  const ultima = partes.length > 1 ? Array.from(partes[partes.length - 1])[0] : '';
  return (primeira + ultima).toLocaleUpperCase('pt-BR');
}
