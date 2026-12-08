export function destinoProtegido(url: string, metodo: string, apiUrl: string, base: string): 'usuarios' | 'cadastro' | null {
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
  if (metodo === 'POST' && (caminho === raiz + '/locais' || caminho === raiz + '/locais/possiveis-duplicados'))
    return 'cadastro';
  if ((metodo === 'GET' || metodo === 'PUT') && caminho === raiz + '/usuarios/me')
    return 'usuarios';
  if (metodo === 'PUT' && (caminho === raiz + '/usuarios/me/sensibilidades' || caminho === raiz + '/usuarios/me/consentimento'))
    return 'usuarios';
  return null;
}

export const INTENCAO_CADASTRO = 'cadastrar-local';
