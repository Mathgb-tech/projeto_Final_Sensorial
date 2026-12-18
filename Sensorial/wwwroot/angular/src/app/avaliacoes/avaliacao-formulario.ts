import { Component, DestroyRef, ElementRef, inject, input, OnInit, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  DadosAvaliacao, dataVisitaLocal, ESCALA, FREQUENCIAS, INTENSIDADES, intensidadeValida,
  temCaracteristica, visitaEmUtc,
} from './avaliacoes-dados';

@Component({
  selector: 'app-avaliacao-formulario',
  imports: [ReactiveFormsModule],
  templateUrl: './avaliacao-formulario.html',
  styleUrls: ['./avaliacao-formulario.css', '../seletores-sensoriais.css'],
})
export class AvaliacaoFormulario implements OnInit {
  private readonly elemento: ElementRef<HTMLElement> = inject(ElementRef);
  readonly inicial = input<DadosAvaliacao>();
  readonly pendente = input.required<boolean>();
  readonly edicao = input(false);
  readonly visitaOriginal = input<string>();
  readonly salvar = output<DadosAvaliacao>();
  readonly cancelar = output<void>();
  readonly intensidades = INTENSIDADES;
  readonly frequencias = FREQUENCIAS;
  readonly escala = ESCALA;
  readonly respostas = [
    { valor: true, rotulo: 'Sim' },
    { valor: false, rotulo: 'Não' },
    { valor: null, rotulo: 'Não sei informar' },
  ];
  readonly fuso = Intl.DateTimeFormat().resolvedOptions().timeZone;
  readonly dataMaxima = signal('');
  private readonly destroy = inject(DestroyRef);
  private atualizarLimite?: ReturnType<typeof setTimeout>;
  readonly tentou = signal(false);
  readonly form = new FormGroup({
    nivelRuido: this.intensidade(),
    nivelIluminacao: this.intensidade(),
    nivelAglomeracao: this.intensidade(),
    nivelOdores: this.intensidade(),
    luzesPiscantes: this.booleano(),
    espacoTranquilo: this.booleano(),
    dataVisita: new FormControl('', { nonNullable: true, validators: [Validators.required,
      control => visitaEmUtc(control.value, Date.now(), this.visitaOriginal()) ? null : { visita: true }] }),
    comentario: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
  }, control => temCaracteristica(control.value as DadosAvaliacao) ? null : { semCaracteristica: true });

  ngOnInit(): void {
    this.atualizarDataMaxima();
    this.destroy.onDestroy(() => clearTimeout(this.atualizarLimite));
    const dados = this.inicial();
    if (dados) this.form.setValue({ ...dados, comentario: dados.comentario ?? '' });
    else this.form.controls.dataVisita.setValue(this.dataMaxima());
  }

  atualizarDataMaxima(): void {
    clearTimeout(this.atualizarLimite);
    const agora = Date.now();
    this.dataMaxima.set(dataVisitaLocal(new Date(agora)));
    this.atualizarLimite = setTimeout(() => this.atualizarDataMaxima(), 60_000 - agora % 60_000);
  }

  dadosLocais(): DadosAvaliacao {
    return this.form.getRawValue();
  }

  enviar(): void {
    if (this.pendente()) return;
    this.atualizarDataMaxima();
    this.tentou.set(true);
    const dados = this.dadosLocais();
    const dataVisita = visitaEmUtc(dados.dataVisita, Date.now(), this.visitaOriginal());
    // Revalida a data com o relógio atual antes do envio.
    this.form.controls.dataVisita.updateValueAndValidity();
    if (!dataVisita || this.form.invalid) {
      requestAnimationFrame(() => this.elemento.nativeElement
        .querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    this.salvar.emit({ ...dados, dataVisita, comentario: dados.comentario?.trim() || null });
  }

  private intensidade(): FormControl<number | null> {
    return new FormControl<number | null>(null, control => intensidadeValida(control.value) ? null : { intensidade: true });
  }

  private booleano(): FormControl<boolean | null> {
    return new FormControl<boolean | null>(null, control => control.value === null || typeof control.value === 'boolean'
      ? null : { booleano: true });
  }
}
