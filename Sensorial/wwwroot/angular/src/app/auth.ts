import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { effect, inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { environment } from '../environments/environment';
import { destinoProtegido, indicaDemonstracao, INTENCAO_CADASTRO, sujeitoJwt } from './auth-destino';

export const profiles = [
  ['NaoInformado', 'Prefiro não informar'],
  ['Autista', 'Pessoa autista'],
  ['SensibilidadeSensorial', 'Pessoa com sensibilidade sensorial'],
  ['FamiliarCuidador', 'Familiar ou cuidador'],
  ['Colaborador', 'Colaborador'],
  ['Outro', 'Outro'],
] as const;

export const sensoryFields = [
  ['ruido', 'Ruídos'], ['iluminacao', 'Iluminação'], ['aglomeracao', 'Aglomerações'],
  ['odores', 'Odores'], ['luzesPiscantes', 'Luzes piscantes'],
] as const;

export type ProfileType = typeof profiles[number][0];
export type Sensitivities = Record<typeof sensoryFields[number][0], number | null>;
type Session = { accessToken: string; expiresAt: string };

export interface DadosConta {
  nome: string;
  email: string;
  tipoPerfil: ProfileType;
  nivelSuporte: number | null;
}

export interface PerfilUsuario extends DadosConta {
  sensibilidades: Sensitivities | null;
  consentimentoPerfilEm: string | null;
  modoDemonstracao: boolean;
}

export interface Registration {
  perfil: DadosConta;
  senha: string;
  consentimento: boolean;
  sensibilidades: Sensitivities | null;
}

export function sensitiveProfile(profile: ProfileType): boolean {
  return profile === 'Autista' || profile === 'SensibilidadeSensorial';
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly session = signal<Session | null>(null);
  private readonly identidadePrivada = signal<{ sub: string | null } | null>(null);
  readonly identidade = this.identidadePrivada.asReadonly();

  constructor() {
    effect(onCleanup => {
      const session = this.session();
      if (!session) return;
      const timer = setTimeout(() => {
        if (this.session() === session) this.session.set(null);
      }, Math.max(0, Date.parse(session.expiresAt) - Date.now()));
      onCleanup(() => clearTimeout(timer));
    });
  }

  login(email: string, senha: string) {
    return this.http.post<Session>(environment.apiUrl + '/auth/login', { email, senha })
      .pipe(tap(session => {
        const sub = sujeitoJwt(session.accessToken);
        if (!sub || this.identidade()?.sub !== sub) this.identidadePrivada.set({ sub });
        this.session.set(session);
      }));
  }

  register(data: Registration) {
    return this.http.post<void>(environment.apiUrl + '/auth/cadastro', data);
  }

  profile() {
    return this.http.get<PerfilUsuario>(environment.apiUrl + '/usuarios/me');
  }

  atualizarPerfil(dados: DadosConta) {
    return this.http.put<PerfilUsuario>(environment.apiUrl + '/usuarios/me', dados);
  }

  atualizarSensibilidades(dados: Sensitivities) {
    return this.http.put<PerfilUsuario>(environment.apiUrl + '/usuarios/me/sensibilidades', dados);
  }

  atualizarConsentimento(consentimento: boolean) {
    return this.http.put<PerfilUsuario>(environment.apiUrl + '/usuarios/me/consentimento', { consentimento });
  }

  token(): string | null {
    const session = this.session();
    return session && Date.parse(session.expiresAt) > Date.now() ? session.accessToken : null;
  }

  tokenDemonstracao(): string | null {
    const token = this.token();
    return indicaDemonstracao(token) ? token : null;
  }

  expirarSessao(token: string | null): boolean {
    const atual = this.token();
    if (atual !== null && atual !== token) return false;
    this.session.set(null);
    return true;
  }

  logout(): void {
    this.session.set(null);
    this.identidadePrivada.set(null);
  }
}

export const authGuard: CanActivateFn = () =>
  inject(AuthService).token() ? true : inject(Router).createUrlTree(['/login'], { queryParams: { retorno: 'perfil' } });

export const jwtInterceptor: HttpInterceptorFn = (request, next) => {
  const destino = destinoProtegido(request.url, request.method, environment.apiUrl, inject(DOCUMENT).baseURI);
  if (!destino) return next(request);
  const auth = inject(AuthService);
  if (destino === 'consulta-locais') {
    const token = auth.tokenDemonstracao();
    return next(token ? request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : request);
  }
  const router = inject(Router);
  const token = auth.token();
  const authorized = token ? request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : request;
  return next(authorized).pipe(catchError(error => {
    if (error instanceof HttpErrorResponse && error.status === 401) {
      if (auth.expirarSessao(token) && destino !== 'avaliacao' && destino !== 'recomendacao') {
        if (destino !== 'cadastro') auth.logout();
        void router.navigate(['/login'], destino === 'cadastro'
          ? { queryParams: { acao: INTENCAO_CADASTRO }, state: { sessaoExpirada: true } } : undefined);
      }
    }
    return throwError(() => error);
  }));
};

export function requestError(error: HttpErrorResponse, registration = false): string {
  if (error.status === 0) return 'Não foi possível conectar à API. Verifique a conexão e tente novamente.';
  if (error.status === 401) return 'E-mail ou senha inválidos. Confira os dados e tente novamente.';
  if (registration && error.status === 409) return 'Esse e-mail já está cadastrado. Use outro endereço ou entre na sua conta.';
  if (registration && error.status === 403) return 'Revise a autorização para o tratamento dos dados sensíveis.';
  if (error.status === 400) return 'Revise os dados informados e tente novamente.';
  return 'O Sensorial está indisponível no momento. Tente novamente.';
}
