import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { environment } from '../environments/environment';
import { destinoProtegido, INTENCAO_CADASTRO } from './auth-destino';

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

type ProfileType = typeof profiles[number][0];
type Sensitivities = Record<typeof sensoryFields[number][0], number | null>;
type Session = { accessToken: string; expiresAt: string };

export interface Registration {
  perfil: { nome: string; email: string; tipoPerfil: ProfileType; nivelSuporte: number | null };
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
  private session: Session | null = null;

  login(email: string, senha: string) {
    return this.http.post<Session>(environment.apiUrl + '/auth/login', { email, senha })
      .pipe(tap(session => this.session = session));
  }

  register(data: Registration) {
    return this.http.post<void>(environment.apiUrl + '/auth/cadastro', data);
  }

  profile() {
    return this.http.get<{ nome: string }>(environment.apiUrl + '/usuarios/me');
  }

  token(): string | null {
    if (!this.session || !(Date.parse(this.session.expiresAt) > Date.now())) {
      this.logout();
      return null;
    }
    return this.session.accessToken;
  }

  logout(): void {
    this.session = null;
  }
}

export const authGuard: CanActivateFn = () =>
  inject(AuthService).token() ? true : inject(Router).createUrlTree(['/login']);

export const jwtInterceptor: HttpInterceptorFn = (request, next) => {
  const destino = destinoProtegido(request.url, request.method, environment.apiUrl, inject(DOCUMENT).baseURI);
  if (!destino) return next(request);
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token();
  const authorized = token ? request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : request;
  return next(authorized).pipe(catchError(error => {
    if (error instanceof HttpErrorResponse && error.status === 401) {
      const tokenAtual = auth.token();
      if (tokenAtual === token || tokenAtual === null) {
        auth.logout();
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
