export function destinoProtegido(url: string, metodo: string, apiUrl: string, base: string): 'usuarios' | 'cadastro' | 'avaliacao' | 'recomendacao' | 'consulta-locais' | null {
  let api: URL;
  let destino: URL;
  try {
    api = new URL(apiUrl);
    destino = new URL(url, base);
  } catch {
    return null;
  }
  if (destino.origin !== api.origin || destino.username || destino.password) return null;

  const raiz = api.pathname.replace(/\/$/, '');
  const caminho = destino.pathname;
  if (metodo === 'GET' && caminho === raiz + '/locais/recomendacoes')
    return 'recomendacao';
  if (metodo === 'GET' && caminho === raiz + '/locais') return 'consulta-locais';
  if (metodo === 'POST' && (caminho === raiz + '/locais' || caminho === raiz + '/locais/possiveis-duplicados'))
    return 'cadastro';
  if ((metodo === 'GET' || metodo === 'PUT') && caminho === raiz + '/usuarios/me')
    return 'usuarios';
  if (metodo === 'PUT' && (caminho === raiz + '/usuarios/me/sensibilidades' || caminho === raiz + '/usuarios/me/consentimento'))
    return 'usuarios';
  if (caminho.startsWith(raiz + '/locais/')) {
    const sufixo = caminho.slice((raiz + '/locais/').length);
    if (metodo === 'GET' && /^[1-9]\d*(\/(avaliacoes|perfil-sensorial))?$/.test(sufixo)) return 'consulta-locais';
    if (metodo === 'POST' && /^[1-9]\d*\/avaliacoes$/.test(sufixo)) return 'avaliacao';
    if (['GET', 'PUT', 'DELETE'].includes(metodo) && /^[1-9]\d*\/avaliacoes\/minha$/.test(sufixo)) return 'avaliacao';
  }
  return null;
}

export const INTENCAO_CADASTRO = 'cadastrar-local';

export const INTENCAO_AVALIAR = 'avaliar-local';

export function localDaIntencao(acao: string | null, local: string | null): number | null {
  if (acao !== INTENCAO_AVALIAR || !local || !/^[1-9]\d*$/.test(local)) return null;
  const id = Number(local);
  return id <= 2147483647 ? id : null;
}

export function intencaoAvaliar(id: number) {
  return { acao: INTENCAO_AVALIAR, local: id };
}

export function intencaoDeAcesso(acao: string | null, local: string | null) {
  if (acao === INTENCAO_CADASTRO) return { acao: INTENCAO_CADASTRO };
  const id = localDaIntencao(acao, local);
  return id === null ? undefined : intencaoAvaliar(id);
}

export function parametrosDeAcesso(acao: string | null, local: string | null, retorno: string | null) {
  return intencaoDeAcesso(acao, local) ?? (retorno === 'perfil' ? { retorno } : undefined);
}

export function sujeitoJwt(token: string): string | null {
  try {
    // Usado apenas para isolar rascunhos em memória. A API valida o JWT.
    const corpo = JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));
    return typeof corpo.sub === 'string' && /^[1-9]\d*$/.test(corpo.sub) ? corpo.sub : null;
  } catch {
    return null;
  }
}

export function indicaDemonstracao(token: string | null): boolean {
  if (!token) return false;
  try {
    // O Angular usa o indicador só para encaminhar o token e invalidar consultas.
    const corpo = JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));
    return corpo.sensorial_demo === '1';
  } catch {
    return false;
  }
}
