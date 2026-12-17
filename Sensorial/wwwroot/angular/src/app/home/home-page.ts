import { PainelAcessibilidade } from '../painel-acessibilidade';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../auth';

@Component({
  selector: 'app-home',
  imports: [PainelAcessibilidade, RouterLink],
  templateUrl: './home-page.html',
  styleUrl: './home-page.css',
})
export class HomePage {
  protected readonly auth = inject(AuthService);
  protected readonly secoes = [
    { id: 'sobre', titulo: 'Sobre o projeto' },
    { id: 'funcionalidades', titulo: 'Funcionalidades' },
    { id: 'como-funciona', titulo: 'Como funciona' },
  ];
  protected readonly recursos = [
    {
      categoria: 'Navegação', titulo: 'Explore a cidade', imagem: 'mapa',
      descricao: 'Navegue pelo mapa interativo de Salvador. Pesquise por nome, endereço, bairro ou CEP e use os filtros por categoria para encontrar estabelecimentos e espaços públicos.',
      alt: 'Mapa de Salvador com a barra de pesquisa, os filtros por categoria e os marcadores de locais',
    },
    {
      categoria: 'Personalização', titulo: 'Encontre lugares compatíveis com você', imagem: 'compatibilidade',
      descricao: 'Informe suas sensibilidades no perfil para consultar uma estimativa de compatibilidade com cada ambiente. As condições do local podem variar.',
      alt: 'Detalhes de um estabelecimento no mapa, com o gráfico circular de compatibilidade estimada',
    },
    {
      categoria: 'Comunidade', titulo: 'Conheça experiências reais', imagem: 'experiencias',
      descricao: 'Leia avaliações sensoriais e comentários da comunidade. Você também pode compartilhar como foi a sua visita e cadastrar locais que ainda não estão no mapa.',
      alt: 'Aba Experiências com comentários da comunidade e detalhes sensoriais por avaliação',
    },
  ];
}
