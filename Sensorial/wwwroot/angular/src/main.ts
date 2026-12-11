import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CanDeactivateFn, provideRouter, RouterOutlet } from '@angular/router';
import { authGuard, jwtInterceptor } from './app/auth';
import { LoginPage } from './app/login';
import { ProfilePage } from './app/profile';
import { RegistrationPage } from './app/registration';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <a class="skip-link" href="#conteudo" (click)="skip($event)">Ir para o conteúdo</a>
    <router-outlet />
  `,
})
class App {
  skip(event: MouseEvent): void {
    event.preventDefault();
    document.getElementById('conteudo')?.focus();
  }
}

const protegerFormulario: CanDeactivateFn<{ podeSair(destino: string): boolean }> =
  (componente, _rota, _estado, proximo) => componente.podeSair(proximo.url);

bootstrapApplication(App, {
  providers: [
    provideHttpClient(withInterceptors([jwtInterceptor])),
    provideRouter([
      { path: '', pathMatch: 'full', loadComponent: () => import('./app/mapa/mapa-page').then(m => m.MapaPage), canDeactivate: [protegerFormulario], title: 'Mapa de Salvador · Sensorial' },
      { path: 'login', component: LoginPage, title: 'Entrar · Sensorial' },
      { path: 'cadastro', component: RegistrationPage, canDeactivate: [protegerFormulario], title: 'Criar conta · Sensorial' },
      { path: 'meu-perfil', component: ProfilePage, canActivate: [authGuard], canDeactivate: [protegerFormulario], title: 'Meu perfil · Sensorial' },
      { path: '**', redirectTo: '' },
    ]),
  ],
}).catch(console.error);
