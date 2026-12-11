import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize, Subscription } from 'rxjs';
import { AuthService } from '../auth';
import { INTENCAO_CADASTRO } from '../auth-destino';
import { focusFirstError } from '../forms';
import { LocaisApi } from './locais-api';
import { CadastroLocal, CATEGORIAS, ConflitoLocal, LocalResposta, PossivelDuplicado } from './locais-dados';
import { RascunhoLocal } from './rascunho-local';
import { ViaCepApi } from './viacep-api';
import { normalizarCep, situacaoViaCep } from './cep';

const formatoCoordenada = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 6, maximumFractionDigits: 6 });

@Component({
  selector: 'app-cadastro-local',
  imports: [ReactiveFormsModule, DecimalPipe],
  templateUrl: './cadastro-local.html',
  styleUrl: './cadastro-local.css',
})
export class CadastroLocalPainel {
  protected readonly rascunho = inject(RascunhoLocal);
  private readonly api = inject(LocaisApi);
  private readonly viaCep = inject(ViaCepApi);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private consultaCep?: Subscription;
  private cepVerificado: string | null = null;

  readonly mapaDisponivel = input.required<boolean>();
  readonly cancelado = output<void>();
  readonly existenteEscolhido = output<number>();
  readonly concluido = output<LocalResposta>();
  readonly categorias = CATEGORIAS;
  readonly ocupacao = signal<'verificando' | 'gravando' | null>(null);
  readonly erro = signal('');
  readonly buscandoCep = signal(false);
  readonly mensagemCep = signal('');
  readonly cepFora = signal(false);
  readonly candidatos = signal<PossivelDuplicado[]>([]);
  readonly distinto = signal(false);
  readonly conflitoFinal = signal(false);
  readonly form = inject(FormBuilder).nonNullable.group({
    nome: [this.rascunho.dados.nome, [Validators.required, Validators.maxLength(150), Validators.pattern(/\S/)]],
    tipo: [this.rascunho.dados.tipo, Validators.required],
    categoria: [this.rascunho.dados.categoria, Validators.required],
    endereco: [this.rascunho.dados.endereco, Validators.maxLength(250)],
    cep: [this.rascunho.dados.cep, [Validators.maxLength(20),
      (controle: AbstractControl<string>) => !controle.value || normalizarCep(controle.value) ? null : { cepInvalido: true }]],
    numero: [this.rascunho.dados.numero, Validators.maxLength(20)],
    descricao: [this.rascunho.dados.descricao, Validators.maxLength(500)],
  });

  constructor() {
    if (this.rascunho.etapa() === 3) this.rascunho.etapa.set(2);
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.rascunho.dados = this.form.getRawValue();
      this.invalidarRevisao();
    });
    this.form.controls.cep.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.consultaCep?.unsubscribe();
      this.cepVerificado = null;
      this.mensagemCep.set('');
      this.cepFora.set(false);
    });
  }

  avancarLocalizacao(): void {
    if (this.mapaDisponivel() && this.rascunho.ponto()) this.irPara(2);
  }

  voltar(etapa: 1 | 2): void {
    if (this.ocupacao()) return;
    this.consultaCep?.unsubscribe();
    this.invalidarRevisao();
    this.irPara(etapa);
  }

  consultarCep(aposConsulta?: () => void): void {
    const controle = this.form.controls.cep;
    controle.markAsTouched();
    const cep = normalizarCep(controle.value);
    if (!cep) {
      this.mensagemCep.set('Informe um CEP com oito dígitos para consultar.');
      return;
    }

    this.consultaCep?.unsubscribe();
    this.buscandoCep.set(true);
    this.mensagemCep.set('');
    this.cepFora.set(false);
    const enderecoAnterior = this.form.controls.endereco.value;

    this.consultaCep = this.viaCep.consultar(cep).pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.buscandoCep.set(false)),
    ).subscribe({
      next: resposta => {
        this.cepVerificado = cep;
        const situacao = situacaoViaCep(resposta);
        if (situacao === 'nao-encontrado') {
          this.mensagemCep.set('CEP não encontrado. Você pode preencher o endereço manualmente.');
        } else if (situacao === 'incompleto') {
          this.mensagemCep.set('O ViaCEP retornou um endereço incompleto. Você pode preenchê-lo manualmente.');
        } else if (situacao === 'fora') {
          this.cepFora.set(true);
          this.mensagemCep.set('Este CEP pertence a outro município. Corrija ou remova o CEP para continuar.');
          return;
        } else {
          const logradouro = typeof resposta?.logradouro === 'string' ? resposta.logradouro.trim() : '';
          const bairro = typeof resposta?.bairro === 'string' ? resposta.bairro.trim() : '';
          if (logradouro && this.form.controls.endereco.value === enderecoAnterior
              && (!aposConsulta || !enderecoAnterior.trim())) {
            this.form.controls.endereco.setValue(logradouro);
          }
          this.mensagemCep.set((logradouro ? 'CEP encontrado em Salvador, BA.' : 'CEP encontrado sem logradouro. Preencha o endereço manualmente.') +
            (bairro ? ' Bairro informado pelo ViaCEP: ' + bairro + '.' : ''));
        }
        aposConsulta?.();
      },
      error: () => {
        this.cepVerificado = cep;
        this.mensagemCep.set('Não foi possível consultar o ViaCEP. Você pode preencher o endereço manualmente.');
        aposConsulta?.();
      },
    });
  }

  revisar(): void {
    if (this.ocupacao() || this.buscandoCep()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid || this.cepFora()) {
      focusFirstError();
      return;
    }
    const textoCep = this.form.controls.cep.value;
    if (textoCep && this.cepVerificado !== normalizarCep(textoCep)) {
      this.consultarCep(() => this.verificarDuplicados());
      return;
    }
    this.verificarDuplicados();
  }

  gravar(): void {
    if (this.ocupacao() || (this.candidatos().length > 0 && !this.distinto())) return;
    const entrada = this.montarEntrada();
    if (!entrada || !this.sessaoValida()) return;

    this.ocupacao.set('gravando');
    this.erro.set('');
    this.api.cadastrar({ ...entrada, confirmarLocalDistinto: this.conflitoFinal() && this.distinto() })
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.ocupacao.set(null)))
      .subscribe({
        next: local => this.concluido.emit(local),
        error: (erro: HttpErrorResponse) => {
          const conflito = erro.error as ConflitoLocal | null;
          if (erro.status === 409 && Array.isArray(conflito?.candidatos) && conflito.candidatos.length) {
            this.conflitoFinal.set(true);
            this.candidatos.set(conflito.candidatos);
            this.distinto.set(false);
            this.erro.set('O servidor encontrou possíveis duplicidades. Confira os locais e confirme novamente se for um local distinto.');
            requestAnimationFrame(() => document.getElementById('erro-cadastro-local')?.focus());
          } else {
            this.tratarErro(erro);
          }
        },
      });
  }

  private verificarDuplicados(): void {
    const entrada = this.montarEntrada();
    if (!entrada || !this.sessaoValida()) return;
    this.invalidarRevisao();
    this.ocupacao.set('verificando');
    this.erro.set('');
    const { nome, categoria, latitude, longitude } = entrada;
    this.api.possiveisDuplicados({ nome, categoria, latitude, longitude })
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.ocupacao.set(null)))
      .subscribe({
        next: candidatos => {
          this.candidatos.set(candidatos);
          this.irPara(3);
        },
        error: (erro: HttpErrorResponse) => this.tratarErro(erro),
      });
  }

  private montarEntrada(): CadastroLocal | null {
    const ponto = this.rascunho.ponto();
    const { nome, tipo, categoria, endereco, cep, numero, descricao } = this.form.getRawValue();
    if (!ponto || !tipo || this.form.invalid || this.cepFora()) return null;
    return { ...ponto, nome: nome.trim(), tipo, categoria, endereco: endereco.trim() || null,
      cep: normalizarCep(cep), numero: numero.trim() || null, descricao: descricao.trim() || null,
      confirmarLocalDistinto: false };
  }

  private sessaoValida(): boolean {
    if (this.auth.token()) return true;
    void this.router.navigate(['/login'], {
      queryParams: { acao: INTENCAO_CADASTRO }, state: { sessaoExpirada: true },
    });
    return false;
  }

  private tratarErro(erro: HttpErrorResponse): void {
    const mensagens = erro.error?.errors;
    if (erro.status === 400 && Array.isArray(mensagens?.localizacao)) {
      this.irPara(1);
      this.erro.set(mensagens.localizacao[0]);
      return;
    }
    this.erro.set(erro.status === 401 ? 'Sua sessão expirou. Entre novamente para retomar o cadastro.'
      : erro.status === 400 ? 'Confira os campos do cadastro antes de continuar.'
      : 'Não foi possível completar a solicitação. Seus dados foram mantidos para tentar novamente.');
  }

  private invalidarRevisao(): void {
    this.distinto.set(false);
    this.conflitoFinal.set(false);
    this.candidatos.set([]);
  }

  coordenada(valor: number): string {
    return formatoCoordenada.format(valor);
  }

  private irPara(etapa: 1 | 2 | 3): void {
    this.erro.set('');
    this.rascunho.etapa.set(etapa);
    requestAnimationFrame(() => document.getElementById('titulo-cadastro-local')?.focus());
  }
}
