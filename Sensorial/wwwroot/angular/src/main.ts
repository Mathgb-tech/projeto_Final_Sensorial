import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CanActivateFn, CanDeactivateFn, NavigationEnd, provideRouter, Router, RouterOutlet, withInMemoryScrolling } from '@angular/router';
import { authGuard, jwtInterceptor } from './app/auth';
import { intencaoDeAcesso } from './app/auth-destino';
import { Acessibilidade } from './app/acessibilidade';
import { PainelAcessibilidade } from './app/painel-acessibilidade';
import { LoginPage } from './app/login';
import { ProfilePage } from './app/profile';
import { RegistrationPage } from './app/registration';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, PainelAcessibilidade],
  template: `
    <a class="skip-link" href="#conteudo" (click)="skip($event)">Ir para o conteúdo</a>
    <router-outlet />
    @if (exibirAcessibilidadeNoPerfil()) { <div class="acessibilidade-rodape"><app-painel-acessibilidade /></div> }
  `,
})
class App {
  protected readonly exibirAcessibilidadeNoPerfil = signal(location.pathname.replace(/\/$/, '') === '/meu-perfil');

  constructor() {
    inject(Acessibilidade);
    inject(Router).events.subscribe(evento => {
      if (evento instanceof NavigationEnd) this.exibirAcessibilidadeNoPerfil.set(new URL(evento.urlAfterRedirects, document.baseURI).pathname === '/meu-perfil');
    });
  }

  skip(event: MouseEvent): void {
    event.preventDefault();
    document.getElementById('conteudo')?.focus();
  }
}

const protegerFormulario: CanDeactivateFn<{ podeSair(destino: string): boolean }> =
  (componente, _rota, _estado, proximo) => componente.podeSair(proximo.url);

const continuarLinkDoMapa: CanActivateFn = rota => {
  const intencao = intencaoDeAcesso(rota.queryParamMap.get('acao'), rota.queryParamMap.get('local'));
  return intencao ? inject(Router).createUrlTree(['/mapa'], { queryParams: intencao }) : true;
};

bootstrapApplication(App, {
  providers: [
    provideHttpClient(withInterceptors([jwtInterceptor])),
    provideRouter([
      { path: '', pathMatch: 'full', loadComponent: () => import('./app/home/home-page').then(m => m.HomePage), canActivate: [continuarLinkDoMapa], title: 'Sensorial · Conheça o ambiente antes de chegar' },
      { path: 'mapa', loadComponent: () => import('./app/mapa/mapa-page').then(m => m.MapaPage), canDeactivate: [protegerFormulario], title: 'Mapa de Salvador · Sensorial' },
      { path: 'login', component: LoginPage, title: 'Entrar · Sensorial' },
      { path: 'cadastro', component: RegistrationPage, canDeactivate: [protegerFormulario], title: 'Criar conta · Sensorial' },
      { path: 'meu-perfil', component: ProfilePage, canActivate: [authGuard], canDeactivate: [protegerFormulario], title: 'Meu perfil · Sensorial' },
      { path: '**', redirectTo: '' },
    ], withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' })),
  ],
}).catch(console.error);
