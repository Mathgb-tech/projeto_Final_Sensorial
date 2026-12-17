import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';

const CHAVE = 'sensorial.acessibilidade';
const PADRAO = { tema: 'claro', texto: 'padrao', contraste: false, movimento: false } as const;
type Preferencias = {
  tema: 'claro' | 'escuro' | 'sistema';
  texto: 'padrao' | 'grande' | 'extragrande';
  contraste: boolean;
  movimento: boolean;
};

@Injectable({ providedIn: 'root' })
export class Acessibilidade {
  private readonly documento = inject(DOCUMENT);
  private readonly janela = this.documento.defaultView;
  private readonly sistemaEscuro = this.preferenciaSistema('(prefers-color-scheme: dark)');
  private readonly sistemaReduzido = this.preferenciaSistema('(prefers-reduced-motion: reduce)');
  readonly preferencias = signal(this.ler());
  readonly aparencia = computed(() => {
    const tema = this.preferencias().tema;
    return tema === 'sistema' ? (this.sistemaEscuro() ? 'escuro' : 'claro') : tema;
  });
  readonly reduzirMovimento = computed(() => this.sistemaReduzido() || this.preferencias().movimento);

  constructor() {
    effect(() => {
      const { texto, contraste } = this.preferencias();
      const raiz = this.documento.documentElement;
      raiz.dataset['tema'] = this.aparencia();
      raiz.dataset['texto'] = texto;
      raiz.toggleAttribute('data-contraste', contraste);
      raiz.toggleAttribute('data-movimento-reduzido', this.reduzirMovimento());
    });
  }

  alterar<K extends keyof Preferencias>(campo: K, valor: Preferencias[K]): void {
    this.salvar({ ...this.preferencias(), [campo]: valor });
  }

  restaurar(): void {
    this.salvar(PADRAO);
  }

  private salvar(valor: Preferencias): void {
    this.preferencias.set(valor);
    try { this.janela?.localStorage.setItem(CHAVE, JSON.stringify(valor)); } catch { /* Mantém a preferência nesta página. */ }
  }

  private ler(): Preferencias {
    try {
      const valor = JSON.parse(this.janela?.localStorage.getItem(CHAVE) ?? 'null');
      return {
        tema: valor?.tema === 'sistema' || valor?.tema === 'escuro' ? valor.tema : PADRAO.tema,
        texto: valor?.texto === 'grande' || valor?.texto === 'extragrande' ? valor.texto : PADRAO.texto,
        contraste: valor?.contraste === true,
        movimento: valor?.movimento === true,
      };
    } catch { return PADRAO; }
  }

  private preferenciaSistema(consulta: string) {
    const media = this.janela?.matchMedia(consulta);
    const estado = signal(media?.matches ?? false);
    const atualizar = (evento: MediaQueryListEvent) => estado.set(evento.matches);
    media?.addEventListener('change', atualizar);
    inject(DestroyRef).onDestroy(() => media?.removeEventListener('change', atualizar));
    return estado;
  }
}
